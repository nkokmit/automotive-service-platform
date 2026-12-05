package com.example.work_order_service.dto.response;

import com.example.work_order_service.enums.WorkOrderServiceStatus;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Tải công việc của một kỹ thuật viên trong khoảng thời gian yêu cầu.
 */
public record TechnicianWorkloadResponse(
        UUID staffId,
        int activeAssignmentsCount,
        List<AssignmentDetail> assignments
) {

    public record AssignmentDetail(
            UUID serviceLineId,
            UUID workOrderId,
            String workOrderCode,
            String serviceName,
            WorkOrderServiceStatus status,
            Boolean isPrimary,
            Instant plannedStartAt,
            Instant plannedEndAt
    ) {
    }
}
