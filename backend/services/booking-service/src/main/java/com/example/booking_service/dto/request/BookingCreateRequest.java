package com.example.booking_service.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.Pattern;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record BookingCreateRequest(
        @NotNull Instant startAt,
        @NotEmpty List<@NotNull UUID> serviceIds,
        @NotBlank @Size(max = 20) String licensePlate,
        @Size(max = 1000) String customerNote,
        @Size(max = 100) String vehicleBrand,
        @Size(max = 100) String vehicleModel,
        @Size(max = 4000) String symptomSummary,
        @Size(max = 500) String damageImageUrl,
        @Pattern(regexp = "[A-Za-z0-9_-]{1,128}", message = "Khóa idempotency không hợp lệ") String idempotencyKey
) {
    public BookingCreateRequest(
            Instant startAt,
            List<UUID> serviceIds,
            String licensePlate,
            String customerNote
    ) {
        this(startAt, serviceIds, licensePlate, customerNote, null, null, null, null, null);
    }

    public BookingCreateRequest(
            Instant startAt,
            List<UUID> serviceIds,
            String licensePlate,
            String customerNote,
            String idempotencyKey
    ) {
        this(startAt, serviceIds, licensePlate, customerNote, null, null, null, null, idempotencyKey);
    }
}
