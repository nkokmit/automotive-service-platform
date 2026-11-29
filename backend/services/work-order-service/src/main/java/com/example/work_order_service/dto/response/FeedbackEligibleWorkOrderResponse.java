package com.example.work_order_service.dto.response;

import java.time.Instant;
import java.util.UUID;

/**
 * Phiếu sửa chữa mà khách hàng được mời đánh giá.
 *
 * <p>{@code workOrderCreatedAt} được thêm để UI khách hàng hiển thị được
 * "Phiếu sửa chữa ngày ..." thay vì mã `WO-<uuid>` quá dài. Đây là trường
 * bổ sung, không ảnh hưởng contract cũ (các client đọc theo tên field).
 */
public record FeedbackEligibleWorkOrderResponse(
        UUID workOrderId,
        String workOrderCode,
        Instant workOrderCreatedAt
) {
}
