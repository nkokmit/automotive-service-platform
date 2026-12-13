package com.example.work_order_service.dto.response;

import java.time.Instant;
import java.util.UUID;

/**
 * Một phiếu bảo hành trả về cho client.
 *
 * <p>Cùng một shape dùng cho cả khách hàng và quản trị - khác nhau chỉ ở
 * chỗ quản trị có thêm thông tin nhận diện (họ tên khách, biển số xe) qua
 * các trường nullable.
 *
 * <p>{@code status} được tính lúc đọc: {@code expiresAt} đã qua thì trả
 * {@code EXPIRED}, không phụ thuộc cột {@code status} trong DB.
 */
public record WarrantyCertificateResponse(
        UUID id,
        UUID workOrderId,
        String workOrderCode,
        UUID serviceId,
        String serviceName,
        Integer warrantyMonths,
        Instant issuedAt,
        Instant expiresAt,
        String status,
        /** Biển số xe - chỉ có ở danh sách quản trị. */
        String licensePlate,
        /** Họ tên khách hàng - chỉ có ở danh sách quản trị. */
        String customerName,
        /** Số điện thoại khách hàng - chỉ có ở danh sách quản trị. */
        String customerPhone
) {
}