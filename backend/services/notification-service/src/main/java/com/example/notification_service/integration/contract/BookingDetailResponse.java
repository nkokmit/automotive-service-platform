package com.example.notification_service.integration.contract;

import java.time.Instant;
import java.util.List;

/** Contract tối thiểu của `StaffBookingResponse` từ booking-service. */
public record BookingDetailResponse(
        List<BookingServiceItem> services,
        Instant startAt
) {
    public record BookingServiceItem(String serviceNameSnapshot) {
    }
}
