package com.example.booking_service.service;

import com.example.booking_service.entity.Booking;
import com.example.booking_service.enums.BookingStatus;
import com.example.booking_service.repository.BookingRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class BookingFulfillmentServiceTest {

    private static final UUID BOOKING_ID = UUID.randomUUID();
    private static final UUID WORK_ORDER_ID = UUID.randomUUID();

    @Mock
    private BookingRepository bookingRepository;
    @Mock
    private BookingStatusHistoryService historyService;

    private BookingFulfillmentService service;

    @BeforeEach
    void setUp() {
        service = new BookingFulfillmentService(bookingRepository, historyService);
    }

    private Booking booking(BookingStatus status, UUID workOrderId) {
        Booking booking = Booking.builder()
                .id(BOOKING_ID)
                .customerId(UUID.randomUUID())
                .licensePlateSnapshot("51A-123.45")
                .startAt(Instant.parse("2026-11-24T16:30:00Z"))
                .endAt(Instant.parse("2026-11-24T17:30:00Z"))
                .workOrderId(workOrderId)
                .status(status)
                .build();
        when(bookingRepository.findByIdForUpdate(BOOKING_ID)).thenReturn(Optional.of(booking));
        return booking;
    }

    @Test
    void closesCheckedInBookingWhenWorkOrderCloses() {
        Booking booking = booking(BookingStatus.CHECKED_IN, WORK_ORDER_ID);

        assertTrue(service.fulfill(BOOKING_ID, WORK_ORDER_ID));

        verify(historyService).recordTransition(
                booking, BookingStatus.CHECKED_IN, BookingStatus.FULFILLED, null, "WORK_ORDER_CLOSED");
        verify(bookingRepository).saveAndFlush(booking);
    }

    @Test
    void ignoresBookingThatIsNotCheckedIn() {
        booking(BookingStatus.CONFIRMED, WORK_ORDER_ID);

        assertFalse(service.fulfill(BOOKING_ID, WORK_ORDER_ID));

        verify(historyService, never()).recordTransition(any(), any(), any(), any(), any());
    }

    @Test
    void isIdempotentForAlreadyFulfilledBooking() {
        booking(BookingStatus.FULFILLED, WORK_ORDER_ID);

        assertFalse(service.fulfill(BOOKING_ID, WORK_ORDER_ID));

        verify(historyService, never()).recordTransition(any(), any(), any(), any(), any());
        verify(bookingRepository, never()).saveAndFlush(any());
    }

    @Test
    void refusesToCloseBookingLinkedToAnotherWorkOrder() {
        booking(BookingStatus.CHECKED_IN, UUID.randomUUID());

        assertFalse(service.fulfill(BOOKING_ID, WORK_ORDER_ID));

        verify(historyService, never()).recordTransition(any(), any(), any(), any(), any());
    }
}
