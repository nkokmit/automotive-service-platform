package com.example.booking_service.messaging;

import java.time.Instant;
import java.util.UUID;

/**
 * Work Order đã đóng (thanh toán xong) - bản sao payload của
 * {@code WorkOrderClosedEvent} bên work-order-service.
 *
 * <p>Mỗi service giữ bản record riêng vì consumer cấu hình
 * {@code spring.json.use.type.headers=false}: không có type header để dựa vào,
 * nên payload chỉ cần khớp tên field.
 */
public record WorkOrderClosedEvent(
        UUID eventId,
        UUID workOrderId,
        UUID bookingId,
        UUID customerId,
        Instant closedAt
) {
}
