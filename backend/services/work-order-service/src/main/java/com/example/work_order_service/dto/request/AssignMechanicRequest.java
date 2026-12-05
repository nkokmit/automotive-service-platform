package com.example.work_order_service.dto.request;

import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * Yêu cầu phân công kỹ thuật viên cho một dòng dịch vụ.
 *
 * <p>Có hai cách gửi:
 *
 * <ul>
 *   <li>{@code mechanicIds} — danh sách kỹ thuật viên, dùng cho dịch vụ cần
 *       nhiều thợ ({@code required_techs > 1}).</li>
 *   <li>{@code mechanicId} — cách cũ, gán một thợ; tương đương
 *       {@code mechanicIds = [mechanicId]}.</li>
 * </ul>
 *
 * <p>Phải cung cấp ít nhất một trong hai.
 */
public record AssignMechanicRequest(
        @Size(max = 20, message = "Tối đa 20 kỹ thuật viên cho một dòng dịch vụ")
        List<UUID> mechanicIds,

        UUID mechanicId
) {
    /**
     * Danh sách kỹ thuật viên cần phân công, đã chuẩn hoá từ hai trường trên.
     */
    public List<UUID> resolvedMechanicIds() {
        if (mechanicIds != null && !mechanicIds.isEmpty()) {
            return List.copyOf(mechanicIds);
        }
        if (mechanicId != null) {
            return List.of(mechanicId);
        }
        return List.of();
    }
}
