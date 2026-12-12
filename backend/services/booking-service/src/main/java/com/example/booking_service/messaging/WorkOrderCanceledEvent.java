package com.example.booking_service.messaging;

import java.time.Instant;
import java.util.UUID;

/**
 * Work Order đã bị hủy - bản sao payload của
 * {@code WorkOrderCanceledEvent} bên work-order-service.
 *
 * <p>Trường hợp quan trọng nhất: khách từ chối báo giá ban đầu. Xe đã nhận
 * (booking CHECKED_IN) nhưng không sửa gì, nên lịch hẹn phải được nhả chứ
 * không giữ sức chứa của xưởng mãi mãi.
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
