package com.example.work_order_service.integration.contract;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.util.UUID;

/**
 * Hồ sơ kỹ thuật viên tối giản từ staff-service
 * ({@code GET /internal/mechanics}).
 *
 * <p>Chỉ chứa những trường cần để hiển thị danh sách chọn thợ - không phải
 * dữ liệu nhạy cảm.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record InternalMechanicContract(
        UUID staffId,
        String employeeCode,
        String fullName,
        String position
) {
}
