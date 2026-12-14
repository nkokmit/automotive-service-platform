package com.example.work_order_service.dto.response;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record BookingSummaryResponse(
        UUID id,
        String licensePlateSnapshot,
        String vehicleBrandSnapshot,
        String vehicleModelSnapshot,
        Instant startAt,
        Instant endAt,
        String status,
        String source,
        String customerNote,
        String symptomSummary,
        String damageImageUrl,
        List<BookingServiceSummaryResponse> services
) {
    public BookingSummaryResponse {
        services = List.copyOf(services);
    }

    public BookingSummaryResponse(
            UUID id,
            String licensePlateSnapshot,
            Instant startAt,
            Instant endAt,
            String status,
            String source,
            String customerNote,
            List<BookingServiceSummaryResponse> services
    ) {
        this(id, licensePlateSnapshot, null, null, startAt, endAt, status, source, customerNote, null, null, services);
    }
}
