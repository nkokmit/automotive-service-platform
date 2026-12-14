package com.example.work_order_service.mapper;

import com.example.work_order_service.dto.response.EstimateResponse;
import com.example.work_order_service.dto.response.EstimateSummaryResponse;
import com.example.work_order_service.dto.response.WorkOrderPartLineResponse;
import com.example.work_order_service.dto.response.WorkOrderServiceLineResponse;
import com.example.work_order_service.entity.Estimate;
import com.example.work_order_service.entity.WorkOrderPartLine;
import com.example.work_order_service.entity.WorkOrderServiceLine;
import com.example.work_order_service.entity.WorkOrderServiceLineTechnician;
import com.example.work_order_service.repository.WorkOrderServiceLineTechnicianRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Component
@RequiredArgsConstructor
public class EstimateMapper {

    private final WorkOrderServiceLineTechnicianRepository technicianRepository;

    public EstimateResponse toResponse(
            Estimate estimate,
            List<WorkOrderServiceLine> serviceLines,
            List<WorkOrderPartLine> partLines
    ) {
        Map<UUID, List<UUID>> techniciansByLine =
                techniciansByLine(serviceLines);
        return new EstimateResponse(
                estimate.getId(),
                estimate.getCode(),
                estimate.getWorkOrder().getId(),
                estimate.getType(),
                estimate.getStatus(),
                estimate.getNote(),
                estimate.getTotalLaborAmount(),
                estimate.getTotalPartsAmount(),
                estimate.getTotalAmount(),
                estimate.getCreatedBy(),
                estimate.getCreatedAt(),
                estimate.getUpdatedAt(),
                serviceLines.stream()
                        .map(line -> toResponse(line, techniciansByLine.getOrDefault(line.getId(), List.of())))
                        .toList(),
                partLines.stream().map(this::toResponse).toList());
    }

    /**
     * Gom danh sách kỹ thuật viên theo từng dòng dịch vụ.
     *
     * <p>Thợ chính ({@code isPrimary}) đứng đầu để khớp với
     * {@code assignedTechId}.
     */
    private Map<UUID, List<UUID>> techniciansByLine(List<WorkOrderServiceLine> serviceLines) {
        if (serviceLines.isEmpty()) {
            return Map.of();
        }
        List<UUID> lineIds = serviceLines.stream().map(WorkOrderServiceLine::getId).toList();
        return technicianRepository.findByServiceLineIds(lineIds)
                .stream()
                .collect(Collectors.groupingBy(
                        WorkOrderServiceLineTechnician::getServiceLineId,
                        Collectors.mapping(
                                WorkOrderServiceLineTechnician::getStaffId,
                                Collectors.toList())));
    }

    public EstimateSummaryResponse toSummary(Estimate estimate) {
        return new EstimateSummaryResponse(
                estimate.getId(),
                estimate.getCode(),
                estimate.getType().name(),
                estimate.getStatus().name(),
                estimate.getTotalAmount(),
                estimate.getCreatedAt());
    }

    private WorkOrderServiceLineResponse toResponse(WorkOrderServiceLine line, List<UUID> assignedTechIds) {
        return new WorkOrderServiceLineResponse(
                line.getId(),
                line.getServiceId(),
                line.getSnapshotName(),
                line.getDurationMinutes(),
                line.getRequiredTechs(),
                line.getUnitPrice(),
                line.getTotalPrice(),
                line.getStatus(),
                line.getAssignedTechId(),
                assignedTechIds,
                line.getPlannedStartAt(),
                line.getPlannedEndAt(),
                line.getCompletedAt(),
                line.getCreatedAt());
    }

    private WorkOrderPartLineResponse toResponse(WorkOrderPartLine line) {
        return new WorkOrderPartLineResponse(
                line.getId(),
                line.getSourceServiceLineId(),
                line.getPartId(),
                line.getSnapshotName(),
                line.getSnapshotSku(),
                line.getSnapshotUnit(),
                line.getRequestedQuantity(),
                line.getReservedQuantity(),
                line.getIssuedQuantity(),
                line.getReleasedQuantity(),
                line.getUnitPrice(),
                line.getTotalPrice(),
                line.getStatus(),
                line.getCreatedAt());
    }
}
