package com.example.work_order_service.dto.response;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Tóm tắt một Estimate (dùng cho danh sách báo giá của một Work Order).
 *
 * @param createdAt thời điểm tạo báo giá — frontend dùng để sắp xếp khi
 *                 server trả về danh sách chưa được sắp xếp.
 */
public record EstimateSummaryResponse(
        UUID id,
        String code,
        String type,
        String status,
        BigDecimal totalAmount,
        Instant createdAt
) {
}
