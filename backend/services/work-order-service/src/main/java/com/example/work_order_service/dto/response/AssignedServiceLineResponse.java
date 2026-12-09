package com.example.work_order_service.dto.response;

import com.example.work_order_service.enums.WorkOrderServiceStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record AssignedServiceLineResponse(
        UUID id,
        UUID estimateId,
        UUID workOrderId,
        String workOrderCode,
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
         *
         * <p>Dài bằng {@code requiredTechs} khi phân công đủ. Phần tử đầu tiên
         * là thợ chính - cũng là {@code assignedTechId}.
         */
        List<UUID> assignedTechIds,
        /**
         * Khung giờ dự kiến mà dòng dịch vụ này chiếm của kỹ thuật viên.
         */
        Instant plannedStartAt,
        Instant plannedEndAt,
        Instant completedAt,
        Instant createdAt
) {
    public AssignedServiceLineResponse {
        assignedTechIds = List.copyOf(assignedTechIds);
    }
}

