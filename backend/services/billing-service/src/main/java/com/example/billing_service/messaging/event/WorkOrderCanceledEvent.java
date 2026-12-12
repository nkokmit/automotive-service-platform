package com.example.billing_service.messaging.event;

import java.time.Instant;
import java.util.UUID;

/**
 * Work Order đã bị hủy - bản sao payload của
 * {@code WorkOrderCanceledEvent} bên work-order-service.
 *
 * <p>{@code bookingId} có thể null với event phát từ phiên bản cũ.
 */
public record WorkOrderCanceledEvent(
        UUID eventId,
        UUID workOrderId,
        Instant canceledAt,
        String reason,
        UUID bookingId
) {
}
