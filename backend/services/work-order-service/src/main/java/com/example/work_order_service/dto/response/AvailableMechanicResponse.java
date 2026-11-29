package com.example.work_order_service.dto.response;

import java.time.Instant;
import java.util.UUID;

/**
 * Thông tin một kỹ thuật viên trong danh sách "có thể phân công".
 *
 * @param staffId        id hồ sơ nhân viên
 * @param employeeCode   mã nhân viên
 * @param fullName       họ tên
 * @param position       chức vụ
 * @param available      có thể phân công cho khung giờ này hay không
 * @param unavailableReason lý do không phân công được (null nếu {@code available})
 * @param busyUntil      thời điểm hết bận (khi đang bận)
 */
public record AvailableMechanicResponse(
        UUID staffId,
        String employeeCode,
        String fullName,
        String position,
        boolean available,
        String unavailableReason,
        Instant busyUntil
) {
}
