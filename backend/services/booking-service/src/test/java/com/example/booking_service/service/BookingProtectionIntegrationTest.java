package com.example.booking_service.service;

import com.example.booking_service.capacity.CapacityCheckResult;
import com.example.booking_service.capacity.ServiceSlot;
import com.example.booking_service.config.BookingProtectionProperties;
import com.example.booking_service.config.ScheduleTimeConfiguration;
import com.example.booking_service.dto.request.BookingCreateRequest;
import com.example.booking_service.dto.response.BookingResponse;
import com.example.booking_service.enums.BookingSource;
import com.example.booking_service.exception.ApiException;
import com.example.booking_service.exception.ErrorCode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@DataJpaTest(showSql = false, properties = {
        "spring.datasource.url=jdbc:h2:mem:booking-protection;MODE=MySQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000",
        "spring.datasource.username=sa", "spring.datasource.password=",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop", "spring.flyway.enabled=false"
})
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({BookingTransactionServiceImpl.class, BookingProtectionService.class,
        BookingProtectionProperties.class, ScheduleTimeConfiguration.class, BookingStatusHistoryServiceImpl.class})
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class BookingProtectionIntegrationTest {
    private static final UUID CUSTOMER = UUID.randomUUID();
    private static final UUID SERVICE = UUID.randomUUID();
    private static final List<ServiceSlot> SERVICES = List.of(new ServiceSlot(SERVICE, "Oil", 30, 1));
    @Autowired private BookingTransactionService transactions;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private BookingProtectionProperties properties;
    @MockitoBean private CapacityCheckService capacity;

    @BeforeEach
    void prepare() throws Exception {
        jdbc.execute("CREATE TABLE IF NOT EXISTS booking_capacity_day_locks (lock_date DATE PRIMARY KEY)");
        // Exercise V6 DDL; only strip MySQL's charset/collation clauses unsupported by H2.
        if (jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.tables WHERE table_name = 'BOOKING_CUSTOMER_LOCKS'",
                Integer.class) == 0) {
            String sql = new ClassPathResource("db/migration/V6__booking_abuse_protection.sql")
                    .getContentAsString(StandardCharsets.UTF_8)
                    .replace("CHARACTER SET ascii COLLATE ascii_bin", "")
                    .replace("ENGINE = InnoDB DEFAULT CHARSET = utf8mb4", "");
            for (String statement : sql.split(";")) {
                if (!statement.isBlank()) jdbc.execute(statement);
            }
        }
        for (String table : List.of("booking_creation_receipts", "booking_status_histories", "booking_services",
                "bookings", "booking_customer_locks", "booking_capacity_day_locks")) {
            jdbc.update("DELETE FROM " + table);
        }
        properties.setMaxActive(3);
        properties.setMaxCreations(5);
        properties.setWindowSeconds(600);
        when(capacity.check(any(), any(), any(List.class))).thenAnswer(call -> {
            Instant start = call.getArgument(0);
            return new CapacityCheckResult(start, start.plusSeconds(1800), List.of());
        });
    }

    private BookingCreateRequest request(int day, String plate, String key) {
        Instant start = LocalDate.now(ZoneOffset.UTC).plusDays(day).atTime(8, 0).toInstant(ZoneOffset.UTC);
        return new BookingCreateRequest(start, List.of(SERVICE), plate, null, key);
    }

    private BookingResponse create(BookingCreateRequest request) {
        return transactions.create(request, CUSTOMER, CUSTOMER, SERVICES, List.of());
    }

    private void expectCode(ErrorCode code, Runnable operation) {
        assertEquals(code, assertThrows(ApiException.class, operation::run).getErrorCode());
    }

    @Test
    void capsActiveBookingsAcrossDatesAndCancellationReleasesQuota() {
        BookingResponse first = create(request(1, "51A-11111", null));
        create(request(2, "51A-22222", null));
        create(request(3, "51A-33333", null));
        expectCode(ErrorCode.BOOKING_ACTIVE_LIMIT_EXCEEDED, () -> create(request(4, "51A-44444", null)));
        transactions.cancel(CUSTOMER, CUSTOMER, first.id(), "Not needed");
        assertNotNull(create(request(4, "51A-44444", null)).id());
    }

    @Test
    void cancelledBookingsStillCountTowardSlidingCreationLimit() {
        for (int i = 1; i <= 5; i++) {
            BookingResponse booking = create(request(i, "51A-12345", null));
            transactions.cancel(CUSTOMER, CUSTOMER, booking.id(), null);
        }
        expectCode(ErrorCode.BOOKING_RATE_LIMIT_EXCEEDED, () -> create(request(6, "51A-12345", null)));
        jdbc.update("UPDATE bookings SET created_at = ?", java.sql.Timestamp.from(Instant.now().minusSeconds(601)));
        assertNotNull(create(request(6, "51A-12345", null)).id());
    }

    @Test
    void replayReturnsSameBookingEvenAtQuotaAndRejectsChangedPayload() {
        BookingCreateRequest original = request(1, "51a123.45", "retry-key");
        BookingResponse first = create(original);
        create(request(2, "51A-22222", null));
        create(request(3, "51A-33333", null));
        assertEquals(first.id(), create(request(1, "51A-12345", "retry-key")).id());
        expectCode(ErrorCode.BOOKING_IDEMPOTENCY_CONFLICT, () -> create(request(4, "51A-12345", "retry-key")));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM booking_creation_receipts", Integer.class));
        assertEquals(3, jdbc.queryForObject("SELECT COUNT(*) FROM booking_status_histories", Integer.class));
    }
    @Test
    void normalizedPlateCannotOverlapAcrossCustomersOrStaffChannels() {
        create(request(1, "51a123.45", null));
        UUID other = UUID.randomUUID();
        expectCode(ErrorCode.BOOKING_VEHICLE_TIME_CONFLICT, () -> transactions.create(
                request(1, "51A-12345", null), other, other, SERVICES, List.of(),
                BookingSource.PHONE, other, "STAFF"));
        BookingCreateRequest adjacent = new BookingCreateRequest(request(1, "51A-12345", null).startAt()
                .plusSeconds(1800), List.of(SERVICE), "51A-12345", null);
        assertNotNull(create(adjacent).id());
    }

    @Test
    void rescheduleCannotIntroducePlateConflictAndKeepsOriginalTime() {
        BookingResponse first = create(request(1, "51A-12345", null));
        create(request(2, "51A-12345", null));
        expectCode(ErrorCode.BOOKING_VEHICLE_TIME_CONFLICT, () -> transactions.reschedule(
                CUSTOMER, first.id(), request(2, "51A-12345", null).startAt(), SERVICES, List.of()));
        assertEquals(first.startAt(), transactions.findMine(CUSTOMER, first.id()).startAt());
    }

    @Test
    void failedCreationDoesNotLeaveReceiptAndSameKeyCanRetry() {
        BookingCreateRequest request = request(1, "51A-12345", "failed-key");
        when(capacity.check(any(), any(), any(List.class)))
                .thenThrow(new ApiException(ErrorCode.INTEGRATION_SERVICE_UNAVAILABLE));
        expectCode(ErrorCode.INTEGRATION_SERVICE_UNAVAILABLE, () -> create(request));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM booking_creation_receipts", Integer.class));
        assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM bookings", Integer.class));
        when(capacity.check(any(), any(), any(List.class)))
                .thenReturn(new CapacityCheckResult(request.startAt(), request.startAt().plusSeconds(1800), List.of()));
        assertNotNull(create(request).id());
    }

    @Test
    void concurrentRequestsOnDifferentDatesCannotExceedCustomerQuota() throws Exception {
        create(request(1, "51A-11111", null));
        create(request(2, "51A-22222", null));
        var results = concurrently(() -> createOrCode(request(3, "51A-33333", null)),
                () -> createOrCode(request(4, "51A-44444", null)));
        assertEquals(1, results.stream().filter(BookingResponse.class::isInstance).count());
        assertTrue(results.contains(ErrorCode.BOOKING_ACTIVE_LIMIT_EXCEEDED));
        assertEquals(3, jdbc.queryForObject("SELECT COUNT(*) FROM bookings", Integer.class));
    }

    @Test
    void concurrentSameKeyCreatesOnlyOneBookingAndHistory() throws Exception {
        // Includes the first-ever customer lock insert race.
        BookingCreateRequest request = request(1, "51A-12345", "concurrent");
        var results = concurrently(() -> create(request), () -> create(request));
        assertEquals(((BookingResponse) results.get(0)).id(), ((BookingResponse) results.get(1)).id());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM bookings", Integer.class));
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM booking_status_histories", Integer.class));
    }

    private Object createOrCode(BookingCreateRequest request) {
        try { return create(request); }
        catch (ApiException exception) { return exception.getErrorCode(); }
    }

    private List<Object> concurrently(Callable<Object> first, Callable<Object> second) throws Exception {
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var futures = List.of(first, second).stream().map(task -> executor.submit(() -> {
                ready.countDown();
                if (!start.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("Start timed out");
                return task.call();
            })).toList();
            assertTrue(ready.await(10, TimeUnit.SECONDS));
            start.countDown();
            return List.of(futures.get(0).get(15, TimeUnit.SECONDS), futures.get(1).get(15, TimeUnit.SECONDS));
        }
    }
}