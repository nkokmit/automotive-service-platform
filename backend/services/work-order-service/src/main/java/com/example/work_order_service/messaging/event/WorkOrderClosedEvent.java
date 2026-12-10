package com.example.work_order_service.messaging.event;

import java.time.Instant;
import java.util.UUID;

/**
 * Work Order đã kết thúc trọn vẹn (đã thanh toán, chuyển CLOSED).
 *
 * <p>Khác với {@link WorkOrderCompletedEvent} - event đó chỉ báo "sửa xong" và
 * còn phải thu tiền. Đây là mốc cuối cùng, nên Booking Service dùng nó để đóng
 * lịch hẹn ({@code CHECKED_IN -> FULFILLED}) thay vì để nhân viên bấm tay.
 */
public record WorkOrderClosedEvent(
        UUID eventId,
        UUID workOrderId,
        UUID bookingId,
        UUID customerId,
        Instant closedAt
) {
}
