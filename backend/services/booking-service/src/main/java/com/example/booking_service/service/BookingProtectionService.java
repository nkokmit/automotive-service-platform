package com.example.booking_service.service;

import com.example.booking_service.common.LicensePlateNormalizer;
import com.example.booking_service.config.BookingProtectionProperties;
import com.example.booking_service.dto.request.BookingCreateRequest;
import com.example.booking_service.exception.ApiException;
import com.example.booking_service.exception.ErrorCode;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;

/** All decisions run in the booking transaction, never in an instance-local cache. */
@Service
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
public class BookingProtectionService {
    private final JdbcTemplate jdbc;
    private final BookingProtectionProperties properties;
    private final Clock clock;

    public void lockCustomer(UUID customerId) {
        // Duplicate-key UPDATE takes an exclusive lock directly. INSERT IGNORE can
        // take shared duplicate-key locks and deadlock when several callers upgrade.
        jdbc.update("""
                INSERT INTO booking_customer_locks (customer_id) VALUES (?)
                ON DUPLICATE KEY UPDATE customer_id = customer_id
                """, customerId.toString());
        jdbc.queryForObject("SELECT customer_id FROM booking_customer_locks WHERE customer_id = ? FOR UPDATE",
                String.class, customerId.toString());
    }

    public Optional<UUID> findReplay(UUID customerId, BookingCreateRequest request) {
        if (request.idempotencyKey() == null) {
            return Optional.empty();
        }
        var receipts = jdbc.query("""
                SELECT booking_id, request_hash FROM booking_creation_receipts
                WHERE customer_id = ? AND request_key = ?
                """, (rs, row) -> new Receipt(UUID.fromString(rs.getString("booking_id")),
                rs.getString("request_hash")), customerId.toString(), request.idempotencyKey());
        if (receipts.isEmpty()) {
            return Optional.empty();
        }
        Receipt receipt = receipts.getFirst();
        if (!receipt.hash().equals(fingerprint(request))) {
            throw new ApiException(ErrorCode.BOOKING_IDEMPOTENCY_CONFLICT);
        }
        return Optional.of(receipt.bookingId());
    }

    public void checkCustomerQuota(UUID customerId) {
        Instant now = clock.instant();
        Long recent = jdbc.queryForObject("""
                SELECT COUNT(*) FROM bookings WHERE customer_id = ? AND source = 'ONLINE' AND created_at > ?
                """, Long.class, customerId.toString(), Timestamp.from(now.minusSeconds(properties.getWindowSeconds())));
        // Count cancelled/no-show bookings too: cancelling must not reset the creation rate.
        if (recent != null && recent >= properties.getMaxCreations()) {
            throw new ApiException(ErrorCode.BOOKING_RATE_LIMIT_EXCEEDED,
                    "Bạn đã tạo quá nhiều lịch hẹn. Vui lòng thử lại sau " + properties.getWindowSeconds() + " giây.");
        }
        Long active = jdbc.queryForObject("""
                SELECT COUNT(*) FROM bookings WHERE customer_id = ?
                AND (status = 'CHECKED_IN' OR (status = 'CONFIRMED' AND end_at > ?))
                """, Long.class, customerId.toString(), Timestamp.from(now));
        if (active != null && active >= properties.getMaxActive()) {
            throw new ApiException(ErrorCode.BOOKING_ACTIVE_LIMIT_EXCEEDED,
                    "Bạn chỉ được có tối đa " + properties.getMaxActive()
                            + " lịch hẹn còn hiệu lực. Vui lòng hủy lịch không cần thiết hoặc liên hệ xưởng.");
        }
    }

    /** Caller holds the capacity day lock; all overlapping bookings are on that day. */
    public void checkPlateOverlap(String plate, Instant start, Instant end, UUID excludedBookingId) {
        Long count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM bookings WHERE license_plate_snapshot = ?
                AND status IN ('CONFIRMED', 'CHECKED_IN') AND start_at < ? AND end_at > ?
                AND id <> ?
                """, Long.class, LicensePlateNormalizer.normalize(plate), Timestamp.from(end), Timestamp.from(start),
                excludedBookingId == null ? "" : excludedBookingId.toString());
        if (count != null && count > 0) {
            throw new ApiException(ErrorCode.BOOKING_VEHICLE_TIME_CONFLICT);
        }
    }

    public void recordReceipt(UUID customerId, BookingCreateRequest request, UUID bookingId) {
        if (request.idempotencyKey() != null) {
            jdbc.update("""
                    INSERT INTO booking_creation_receipts (customer_id, request_key, request_hash, booking_id)
                    VALUES (?, ?, ?, ?)
                    """, customerId.toString(), request.idempotencyKey(), fingerprint(request), bookingId.toString());
        }
    }

    private String fingerprint(BookingCreateRequest request) {
        // Length-prefix the note to avoid ambiguous delimiters. Service order is significant.
        String note = request.customerNote() == null ? "" : request.customerNote().strip();
        String payload = request.startAt() + "|" + request.serviceIds() + "|"
                + LicensePlateNormalizer.normalize(request.licensePlate()) + "|" + note.length() + ":" + note;
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(payload.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
    }

    private record Receipt(UUID bookingId, String hash) { }
}