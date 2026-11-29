package com.example.work_order_service.service;

import com.example.work_order_service.dto.response.AvailableMechanicResponse;
import com.example.work_order_service.entity.WorkOrderServiceLine;
import com.example.work_order_service.entity.WorkOrderServiceLineTechnician;
import com.example.work_order_service.exception.ApiException;
import com.example.work_order_service.exception.ErrorCode;
import com.example.work_order_service.integration.client.StaffServiceClient;
import com.example.work_order_service.integration.contract.InternalMechanicContract;
import com.example.work_order_service.integration.contract.ServiceApiResponse;
import com.example.work_order_service.integration.contract.StaffScheduleContract;
import com.example.work_order_service.repository.WorkOrderServiceLineTechnicianRepository;
import feign.FeignException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * Danh sách kỹ thuật viên **có thể phân công** cho một dòng dịch vụ.
 *
 * <p>Dùng cho màn hình phân công của tư vấn viên: thay vì hiển thị tất cả
 * nhân viên rồi để backend báo lỗi, frontend gọi endpoint này để chỉ hiện
 * những thợ thực sự rảnh trong ca, kèm lý do nếu không rảnh.
 *
 * <p>Đây là API <b>tham khảo</b> (read-only). Ràng buộc cứng thật sự vẫn được
 * enforce lại trong {@link WorkOrderServiceLineTransaction#assign} — có thể
 * có khoảng thời gian giữa lúc gọi endpoint này và lúc bấm "Gán" mà trạng
 * thái đã thay đổi.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class MechanicAvailabilityService {

    private final StaffServiceClient staffServiceClient;
    private final WorkOrderServiceLineTechnicianRepository technicianRepository;
    private final MechanicSchedulingService schedulingService;

    /**
     * Danh sách kỹ thuật viên kèm trạng thái rảnh/bận cho khung giờ của dòng
     * dịch vụ.
     *
     * @param serviceLineId dòng dịch vụ cần phân công
     * @param bookingStart  thời điểm bắt đầu lịch hẹn
     * @param siblings      các dòng dịch vụ cùng báo giá, đã sắp xếp
     * @param target        dòng dịch vụ cần tính khung giờ
     */
    public List<AvailableMechanicResponse> listAvailableMechanics(UUID serviceLineId, Instant bookingStart,
                                                                   List<WorkOrderServiceLine> siblings,
                                                                   WorkOrderServiceLine target) {        List<InternalMechanicContract> mechanics = fetchMechanics();
        MechanicSchedulingService.PlannedWindow window =
                schedulingService.resolveWindow(bookingStart, siblings, target);

        List<AvailableMechanicResponse> result = new ArrayList<>(mechanics.size());
        for (InternalMechanicContract mechanic : mechanics) {
            List<StaffScheduleContract.Interval> intervals =
                    schedulingService.shiftsOf(mechanic.staffId(), window);

            String reason = null;
            Instant busyUntil = null;
            if (!schedulingService.coversFully(intervals, window)) {
                reason = "Ngoài ca làm việc";
            } else {
                List<WorkOrderServiceLineTechnician> conflicts =
                        technicianRepository.findConflictingAssignments(
                                mechanic.staffId(), window.startAt(), window.endAt());
                List<WorkOrderServiceLineTechnician> realConflicts = conflicts.stream()
                        .filter(conflict -> !conflict.getServiceLineId().equals(serviceLineId))
                        .toList();
                if (!realConflicts.isEmpty()) {
                    reason = "Đang bận";
                    busyUntil = realConflicts.stream()
                            .map(conflict -> conflict.getServiceLine().getPlannedEndAt())
                            .filter(Objects::nonNull)
                            .max(Comparator.naturalOrder())
                            .orElse(null);
                }
            }
            result.add(new AvailableMechanicResponse(
                    mechanic.staffId(),
                    mechanic.employeeCode(),
                    mechanic.fullName(),
                    mechanic.position(),
                    reason == null,
                    reason,
                    busyUntil));
        }
        return result;
    }

    private List<InternalMechanicContract> fetchMechanics() {
        ServiceApiResponse<List<InternalMechanicContract>> response;
        try {
            response = staffServiceClient.getMechanics();
        } catch (FeignException exception) {
            log.warn("Không lấy được danh sách kỹ thuật viên: {}", exception.getMessage());
            throw new ApiException(ErrorCode.INTEGRATION_SERVICE_UNAVAILABLE,
                    "Không thể lấy danh sách kỹ thuật viên từ Staff Service");
        }
        List<InternalMechanicContract> mechanics = response == null ? null : response.result();
        if (response == null || response.code() != 0 || mechanics == null) {
            throw new ApiException(ErrorCode.INTEGRATION_SERVICE_UNAVAILABLE,
                    "Staff Service trả về danh sách kỹ thuật viên không hợp lệ");
        }
        return mechanics;
    }
}
