package com.example.work_order_service.service;

import com.example.work_order_service.dto.response.AssignedServiceLineResponse;
import com.example.work_order_service.dto.response.TechnicianWorkloadResponse;
import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.entity.WorkOrderServiceLine;
import com.example.work_order_service.entity.WorkOrderServiceLineTechnician;
import com.example.work_order_service.entity.WorkOrderServiceLineTechnicianId;
import com.example.work_order_service.enums.WorkOrderServiceStatus;
import com.example.work_order_service.enums.WorkOrderStatus;
import com.example.work_order_service.exception.ApiException;
import com.example.work_order_service.exception.ErrorCode;
import com.example.work_order_service.integration.StaffIntegrationService;
import com.example.work_order_service.repository.WorkOrderRepository;
import com.example.work_order_service.repository.WorkOrderServiceLineRepository;
import com.example.work_order_service.repository.WorkOrderServiceLineTechnicianRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class WorkOrderServiceLineTransaction {

    private static final Duration MAX_WORKLOAD_WINDOW = Duration.ofDays(31);

    private final WorkOrderServiceLineRepository serviceLineRepository;
    private final WorkOrderRepository workOrderRepository;
    private final WorkOrderServiceLineTechnicianRepository technicianRepository;
    private final MechanicSchedulingService schedulingService;
    private final StaffIntegrationService staffIntegrationService;

    /**
     * Phân công kỹ thuật viên cho dòng dịch vụ.
     *
     * <p>Áp dụng **ràng buộc cứng** theo thứ tự:
     *
     * <ol>
     *   <li>Dòng dịch vụ phải {@code APPROVED} và thuộc Work Order
     *       {@code IN_PROGRESS}.</li>
     *   <li>Số kỹ thuật viên phải đúng bằng {@code required_techs}.</li>
     *   <li>Mỗi kỹ thuật viên phải là kỹ thuật viên đang hoạt động.</li>
     *   <li>Mỗi kỹ thuật viên phải có ca làm việc phủ hết khung giờ của dòng.</li>
     *   <li>Không kỹ thuật viên nào được bận trong khung giờ đó.</li>
     * </ol>
     *
     * <p>Phân công thay thế: gọi lại với danh sách khác sẽ thay toàn bộ nhóm
     * kỹ thuật viên cũ.
     */
    @Transactional
    public AssignedServiceLineResponse assign(UUID serviceLineId, List<UUID> mechanicIds) {
        WorkOrderServiceLine line = findLineForUpdate(serviceLineId);
        WorkOrder workOrder = findWorkOrderForUpdate(line);
        requireWorkOrderInProgress(workOrder);
        if (line.getStatus() != WorkOrderServiceStatus.APPROVED) {
            throw invalidTransition("Chỉ có thể phân công dòng dịch vụ đã được duyệt");
        }

        List<UUID> requested = normalizeMechanicIds(mechanicIds);
        int required = line.getRequiredTechs() == null ? 1 : line.getRequiredTechs();
        if (requested.size() != required) {
            throw new ApiException(ErrorCode.INSUFFICIENT_TECHNICIANS,
                    "Dịch vụ này cần đúng " + required + " kỹ thuật viên, "
                            + "nhưng đã chọn " + requested.size());
        }

        // 1. Mọi kỹ thuật viên phải hợp lệ và là kỹ thuật viên đang hoạt động.
        for (UUID mechanicId : requested) {
            staffIntegrationService.requireActiveMechanic(mechanicId);
        }

        // 2. Khung giờ dự kiến của dòng dịch vụ.
        Instant bookingStart = schedulingService.requireBookingStart(workOrder);
        List<WorkOrderServiceLine> siblings =
                serviceLineRepository.findByEstimateIdOrdered(line.getEstimate().getId());
        MechanicSchedulingService.PlannedWindow window =
                schedulingService.resolveWindow(bookingStart, siblings, line);

        // 3. Ràng buộc cứng: trong ca + không bận.
        for (UUID mechanicId : requested) {
            schedulingService.requireWithinShift(mechanicId, window);
            schedulingService.requireNoTimeConflict(mechanicId, window, serviceLineId);
        }

        // 4. Ghi nhóm kỹ thuật viên.
        technicianRepository.deleteAllByIdServiceLineId(serviceLineId);
        technicianRepository.flush();

        UUID primary = requested.get(0);
        List<WorkOrderServiceLineTechnician> technicians = new ArrayList<>();
        for (int index = 0; index < requested.size(); index++) {
            technicians.add(WorkOrderServiceLineTechnician.builder()
                    .id(new WorkOrderServiceLineTechnicianId(serviceLineId, requested.get(index)))
                    .isPrimary(index == 0)
                    .build());
        }
        technicianRepository.saveAll(technicians);

        // 5. Đồng bộ cột legacy `assigned_tech_id` + khung giờ dự kiến.
        line.setAssignedTechId(primary);
        line.setPlannedStartAt(window.startAt());
        line.setPlannedEndAt(window.endAt());
        WorkOrderServiceLine saved = serviceLineRepository.save(line);

        List<UUID> assignedTechIds = technicians.stream()
                .map(WorkOrderServiceLineTechnician::getStaffId)
                .toList();
        return toResponse(saved, assignedTechIds);
    }

    /**
     * Ngữ cảnh dùng để tính khung giờ của một dòng dịch vụ: thời điểm bắt đầu
     * lịch hẹn và danh sách các dòng cùng báo giá (đã sắp xếp).
     */
    public record PlanningContext(
            Instant bookingStart,
            List<WorkOrderServiceLine> siblings,
            WorkOrderServiceLine target
    ) {
    }

    /**
     * Chuẩn bị ngữ cảnh tính khung giờ cho một dòng dịch vụ.
     */
    @Transactional(readOnly = true)
    public PlanningContext planningContext(UUID serviceLineId) {
        WorkOrderServiceLine line = serviceLineRepository.findById(serviceLineId)
                .orElseThrow(() -> new ApiException(ErrorCode.SERVICE_LINE_NOT_FOUND));
        WorkOrder workOrder = line.getEstimate().getWorkOrder();
        Instant bookingStart = schedulingService.requireBookingStart(workOrder);
        List<WorkOrderServiceLine> siblings =
                serviceLineRepository.findByEstimateIdOrdered(line.getEstimate().getId());
        return new PlanningContext(bookingStart, siblings, line);
    }

    @Transactional(readOnly = true)
    public List<AssignedServiceLineResponse> listAssigned(
            UUID mechanicId,
            WorkOrderServiceStatus status
    ) {
        List<WorkOrderServiceLine> lines = status == null
                ? serviceLineRepository.findByAssignedTechIdOrderByCreatedAtAsc(mechanicId)
                : serviceLineRepository.findByAssignedTechIdAndStatusOrderByCreatedAtAsc(mechanicId, status);
        Map<UUID, List<UUID>> byLine = techniciansByLine(lines);
        return lines.stream().map(line -> toResponse(line, byLine.getOrDefault(line.getId(), List.of())))
                .toList();
    }

    /**
     * Tải công việc của tất cả kỹ thuật viên trong khoảng {@code [from, to)}.
     *
     * <p>Chỉ tính các dòng APPROVED hoặc IN_PROGRESS đã có khung giờ, giống
     * quy tắc kiểm tra xung đột khi phân công.
     */
    @Transactional(readOnly = true)
    public List<TechnicianWorkloadResponse> getWorkload(Instant from, Instant to) {
        if (from == null || to == null || !from.isBefore(to)) {
            throw new ApiException(ErrorCode.INVALID_REQUEST,
                    "Khoảng thời gian không hợp lệ: from phải trước to");
        }
        if (Duration.between(from, to).compareTo(MAX_WORKLOAD_WINDOW) > 0) {
            throw new ApiException(ErrorCode.INVALID_REQUEST,
                    "Khoảng thời gian tối đa là " + MAX_WORKLOAD_WINDOW.toDays() + " ngày");
        }

        List<WorkOrderServiceLineTechnician> rows =
                technicianRepository.findActiveAssignmentsOverlapping(from, to);
        Map<UUID, List<WorkOrderServiceLineTechnician>> byStaff = rows.stream()
                .collect(Collectors.groupingBy(
                        WorkOrderServiceLineTechnician::getStaffId,
                        java.util.LinkedHashMap::new,
                        Collectors.toList()));

        return byStaff.entrySet().stream()
                .map(entry -> new TechnicianWorkloadResponse(
                        entry.getKey(),
                        entry.getValue().size(),
                        entry.getValue().stream()
                                .map(this::toAssignmentDetail)
                                .toList()))
                .toList();
    }

    private TechnicianWorkloadResponse.AssignmentDetail toAssignmentDetail(
            WorkOrderServiceLineTechnician technician
    ) {
        WorkOrderServiceLine line = technician.getServiceLine();
        WorkOrder workOrder = line.getEstimate().getWorkOrder();
        return new TechnicianWorkloadResponse.AssignmentDetail(
                line.getId(),
                workOrder.getId(),
                workOrder.getCode(),
                line.getSnapshotName(),
                line.getStatus(),
                technician.getIsPrimary(),
                line.getPlannedStartAt(),
                line.getPlannedEndAt());
    }

    @Transactional
    public AssignedServiceLineResponse start(UUID serviceLineId, UUID mechanicId) {
        WorkOrderServiceLine line = findLineForUpdate(serviceLineId);
        WorkOrder workOrder = findWorkOrderForUpdate(line);
        requireAssignedMechanic(line, mechanicId);
        requireWorkOrderInProgress(workOrder);
        if (line.getStatus() != WorkOrderServiceStatus.APPROVED) {
            throw invalidTransition("Chỉ có thể bắt đầu dòng dịch vụ đã được duyệt");
        }

        line.setStatus(WorkOrderServiceStatus.IN_PROGRESS);
        WorkOrderServiceLine saved = serviceLineRepository.save(line);
        return toResponse(saved, techniciansOf(saved));
    }

    @Transactional
    public AssignedServiceLineResponse complete(UUID serviceLineId, UUID mechanicId) {
        WorkOrderServiceLine line = findLineForUpdate(serviceLineId);
        WorkOrder workOrder = findWorkOrderForUpdate(line);
        requireAssignedMechanic(line, mechanicId);
        requireWorkOrderInProgress(workOrder);
        if (line.getStatus() != WorkOrderServiceStatus.IN_PROGRESS) {
            throw invalidTransition("Chỉ có thể hoàn tất dòng dịch vụ đang IN_PROGRESS");
        }

        line.setStatus(WorkOrderServiceStatus.COMPLETED);
        line.setCompletedAt(Instant.now());
        WorkOrderServiceLine saved = serviceLineRepository.save(line);
        return toResponse(saved, techniciansOf(saved));
    }

    /**
     * Hoàn tất dòng dịch vụ mà **không** yêu cầu là kỹ thuật viên được phân
     * công.
     *
     * <p>Dành cho tư vấn viên (role SERVICE_ADVISOR) khi kỹ thuật viên đã thực
     * hiện xong nhưng chưa cập nhật hệ thống. Dòng dịch vụ được phép chuyển
     * từ {@code APPROVED} hoặc {@code IN_PROGRESS} sang {@code COMPLETED}.
     */
    @Transactional
    public AssignedServiceLineResponse completeForce(UUID serviceLineId, UUID actorId) {
        WorkOrderServiceLine line = findLineForUpdate(serviceLineId);
        WorkOrder workOrder = findWorkOrderForUpdate(line);
        requireWorkOrderInProgress(workOrder);
        if (line.getStatus() != WorkOrderServiceStatus.APPROVED
                && line.getStatus() != WorkOrderServiceStatus.IN_PROGRESS) {
            throw invalidTransition("Chỉ có thể hoàn tất dòng dịch vụ đang APPROVED hoặc IN_PROGRESS");
        }

        line.setStatus(WorkOrderServiceStatus.COMPLETED);
        line.setCompletedAt(Instant.now());
        WorkOrderServiceLine saved = serviceLineRepository.save(line);
        return toResponse(saved, techniciansOf(saved));
    }

    /**
     * Chuẩn hoá danh sách id: bỏ rỗng, loại trùng, giữ thứ tự.
     */
    private List<UUID> normalizeMechanicIds(List<UUID> mechanicIds) {
        if (mechanicIds == null || mechanicIds.isEmpty()) {
            throw new ApiException(ErrorCode.INSUFFICIENT_TECHNICIANS,
                    "Cần ít nhất một kỹ thuật viên");
        }
        Set<UUID> unique = new LinkedHashSet<>();
        for (UUID id : mechanicIds) {
            if (id == null) {
                throw new ApiException(ErrorCode.INVALID_REQUEST,
                        "Danh sách kỹ thuật viên chứa giá trị rỗng");
            }
            if (!unique.add(id)) {
                throw new ApiException(ErrorCode.DUPLICATE_TECHNICIAN_ASSIGNMENT,
                        "Kỹ thuật viên bị lặp trong danh sách: " + id);
            }
        }
        return List.copyOf(unique);
    }

    private WorkOrderServiceLine findLineForUpdate(UUID serviceLineId) {
        return serviceLineRepository.findByIdForUpdate(serviceLineId)
                .orElseThrow(() -> new ApiException(ErrorCode.SERVICE_LINE_NOT_FOUND));
    }

    private WorkOrder findWorkOrderForUpdate(WorkOrderServiceLine line) {
        return workOrderRepository.findByIdForUpdate(line.getEstimate().getWorkOrder().getId())
                .orElseThrow(() -> new ApiException(ErrorCode.WORK_ORDER_NOT_FOUND));
    }

    private void requireWorkOrderInProgress(WorkOrder workOrder) {
        if (workOrder.getStatus() != WorkOrderStatus.IN_PROGRESS) {
            throw invalidTransition("Work Order phải ở trạng thái IN_PROGRESS");
        }
    }

    private void requireAssignedMechanic(WorkOrderServiceLine line, UUID mechanicId) {
        if (!mechanicId.equals(line.getAssignedTechId())) {
            throw new ApiException(ErrorCode.UNAUTHORIZED,
                    "Chỉ mechanic được phân công mới có thể cập nhật dòng dịch vụ");
        }
    }

    private ApiException invalidTransition(String message) {
        return new ApiException(ErrorCode.INVALID_SERVICE_LINE_STATUS_TRANSITION, message);
    }

    /** Nhóm kỹ thuật viên của một dòng dịch vụ. */
    private List<UUID> techniciansOf(WorkOrderServiceLine line) {
        return technicianRepository.findByIdServiceLineId(line.getId())
                .stream()
                .sorted(java.util.Comparator
                        .comparing((WorkOrderServiceLineTechnician technician) ->
                                !Boolean.TRUE.equals(technician.getIsPrimary()))
                        .thenComparing(WorkOrderServiceLineTechnician::getCreatedAt))
                .map(WorkOrderServiceLineTechnician::getStaffId)
                .toList();
    }

    /** Nhóm kỹ thuật viên của nhiều dòng dịch vụ, gom theo id dòng. */
    private Map<UUID, List<UUID>> techniciansByLine(List<WorkOrderServiceLine> lines) {
        if (lines.isEmpty()) {
            return Map.of();
        }
        List<UUID> lineIds = lines.stream().map(WorkOrderServiceLine::getId).toList();
        return technicianRepository.findByServiceLineIds(lineIds)
                .stream()
                .collect(Collectors.groupingBy(
                        WorkOrderServiceLineTechnician::getServiceLineId,
                        Collectors.mapping(
                                WorkOrderServiceLineTechnician::getStaffId,
                                Collectors.toList())));
    }

    private AssignedServiceLineResponse toResponse(WorkOrderServiceLine line, List<UUID> assignedTechIds) {
        var estimate = line.getEstimate();
        var workOrder = estimate.getWorkOrder();
        return new AssignedServiceLineResponse(
                line.getId(),
                estimate.getId(),
                workOrder.getId(),
                workOrder.getCode(),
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
}
