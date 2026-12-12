package com.example.work_order_service.messaging.event;

import java.time.Instant;
import java.util.UUID;

/**
 * Work Order đã bị hủy.
 *
 * <p>{@code bookingId} cho phép booking-service nhả lịch hẹn mà không phải tra
 * ngược (bảng bookings không được cập nhật work_order_id ở luồng hiện tại).
 * Với event cũ chưa có trường này, giá trị là null.
 */
public record WorkOrderCanceledEvent(
        UUID eventId,
        UUID workOrderId,
        Instant canceledAt,
        String reason,
        UUID bookingId
) {
}
