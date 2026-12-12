package com.example.work_order_service.dto.response;

import com.example.work_order_service.enums.WorkOrderServiceStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record WorkOrderServiceLineResponse(
        UUID id,
        UUID serviceId,
        String snapshotName,
        Integer durationMinutes,
        Integer requiredTechs,
        BigDecimal unitPrice,
        BigDecimal totalPrice,
        WorkOrderServiceStatus status,
        UUID assignedTechId,
        /**
         * Toàn bộ kỹ thuật viên được phân công cho dòng dịch vụ này.
         * Phần tử đầu tiên là thợ chính - cũng là {@code assignedTechId}.
         */
        List<UUID> assignedTechIds,
        /** Khung giờ dự kiến bắt đầu mà dòng dịch vụ chiếm của thợ. */
        Instant plannedStartAt,
        /** Khung giờ dự kiến kết thúc. */
        Instant plannedEndAt,
        Instant completedAt,
        Instant createdAt
) {
    public WorkOrderServiceLineResponse {
        assignedTechIds = List.copyOf(assignedTechIds);
    }
}
