package com.example.work_order_service.service;

import com.example.work_order_service.dto.request.AssignMechanicRequest;
import com.example.work_order_service.dto.response.AssignedServiceLineResponse;
import com.example.work_order_service.dto.response.AvailableMechanicResponse;
import com.example.work_order_service.dto.response.TechnicianWorkloadResponse;
import com.example.work_order_service.enums.WorkOrderServiceStatus;
import com.example.work_order_service.exception.ApiException;
import com.example.work_order_service.exception.ErrorCode;
import com.example.work_order_service.integration.StaffIntegrationService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class WorkOrderServiceLineService {

    private final WorkOrderServiceLineTransaction transaction;
    private final StaffIntegrationService staffIntegrationService;
    private final MechanicAvailabilityService availabilityService;

    public AssignedServiceLineResponse assign(UUID serviceLineId, AssignMechanicRequest request) {
        List<UUID> mechanicIds = request.resolvedMechanicIds();
        if (mechanicIds.isEmpty()) {
            throw new ApiException(ErrorCode.INSUFFICIENT_TECHNICIANS,
                    "Cần ít nhất một kỹ thuật viên để phân công");
        }
        return transaction.assign(serviceLineId, mechanicIds);
    }

    /**
     * Danh sách kỹ thuật viên có thể phân công cho dòng dịch vụ, kèm lý do nếu
     * không rảnh.
     */
    public List<AvailableMechanicResponse> listAvailableMechanics(UUID serviceLineId) {
        WorkOrderServiceLineTransaction.PlanningContext context = transaction.planningContext(serviceLineId);
        return availabilityService.listAvailableMechanics(
                serviceLineId,
                context.bookingStart(),
                context.siblings(),
                context.target());
    }

    /**
     * Tải công việc của kỹ thuật viên trong khoảng {@code [from, to)}. Chỉ đọc.
     */
    public List<TechnicianWorkloadResponse> getWorkload(Instant from, Instant to) {
        return transaction.getWorkload(from, to);
    }

    public List<AssignedServiceLineResponse> getMyLines(WorkOrderServiceStatus status, Jwt jwt) {
        UUID mechanicId = staffIntegrationService.requireActiveStaffForUser(requireUserId(jwt));
        return transaction.listAssigned(mechanicId, status);
    }

    public AssignedServiceLineResponse start(UUID serviceLineId, Jwt jwt) {
        UUID mechanicId = staffIntegrationService.requireActiveStaffForUser(requireUserId(jwt));
        return transaction.start(serviceLineId, mechanicId);
    }

    public AssignedServiceLineResponse complete(UUID serviceLineId, Jwt jwt) {
        UUID mechanicId = staffIntegrationService.requireActiveStaffForUser(requireUserId(jwt));
        return transaction.complete(serviceLineId, mechanicId);
    }

    /**
     * Đánh dấu hoàn thành một hạng mục dịch vụ **thay kỹ thuật viên** được
     * phân công.
     *
     * <p>Dành cho tư vấn viên khi kỹ thuật viên đã làm xong hạng mục nhưng
     * chưa cập nhật hệ thống (thợ nghỉ, rời xưởng, hoặc quên bấm nút). Không
     * yêu cầu tài khoản có hồ sơ nhân viên kỹ thuật vì tư vấn viên không
     * phải là thợ.
     *
     * <p>Yêu cầu authority {@code SERVICE_LINE_COMPLETE_FORCE}.
     */
    public AssignedServiceLineResponse completeForce(UUID serviceLineId, Jwt jwt) {
        UUID actorId = requireUserId(jwt);
        return transaction.completeForce(serviceLineId, actorId);
    }

    private UUID requireUserId(Jwt jwt) {
        if (jwt == null) {
            throw new ApiException(ErrorCode.UNAUTHENTICATED);
        }
        try {
            return UUID.fromString(jwt.getClaimAsString("userId"));
        } catch (IllegalArgumentException | NullPointerException exception) {
            throw new ApiException(ErrorCode.UNAUTHENTICATED);
        }
    }
}
