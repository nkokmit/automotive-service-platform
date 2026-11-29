package com.example.staff_service.dto.response;

import java.util.UUID;

/**
 * Hồ sơ kỹ thuật viên tối giản cho service nội bộ.
 *
 * <p>Chỉ chứa những trường cần để hiển thị danh sách chọn thợ — không phải
 * dữ liệu nhạy cảm. Khác với {@code StaffResponse}, endpoint này không yêu
 * cầu authority quản lý nhân viên nên service khác có thể gọi an toàn.
 */
public record InternalMechanicResponse(
        UUID staffId,
        String employeeCode,
        String fullName,
        String position
) {
}
