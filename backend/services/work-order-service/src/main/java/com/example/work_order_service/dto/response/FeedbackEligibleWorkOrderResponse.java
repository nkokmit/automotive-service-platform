package com.example.work_order_service.dto.response;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Phiếu sửa chữa mà khách hàng được mời đánh giá.
 *
 * <p>{@code workOrderCreatedAt} được thêm để UI khách hàng hiển thị được
 * "Phiếu sửa chữa ngày ..." thay vì mã `WO-<uuid>` quá dài. Đây là trường
 * bổ sung, không ảnh hưởng contract cũ (các client đọc theo tên field).
 *
 * <p>{@code services} liệt kê các dòng dịch vụ đã hoàn thành để khách chấm điểm
 * riêng từng dịch vụ nếu muốn; rỗng với các phiếu chỉ có phụ tùng.
 */
public record FeedbackEligibleWorkOrderResponse(
        UUID workOrderId,
        String workOrderCode,
        Instant workOrderCreatedAt,
        List<CompletedService> services
) {

    public record CompletedService(
            UUID serviceLineId,
            UUID serviceId,
            String serviceName
    ) {
    }
}
