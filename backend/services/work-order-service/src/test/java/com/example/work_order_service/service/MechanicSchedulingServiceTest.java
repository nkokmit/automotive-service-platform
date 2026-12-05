package com.example.work_order_service.service;

import com.example.work_order_service.entity.WorkOrderServiceLine;
import com.example.work_order_service.entity.WorkOrderServiceLineTechnician;
import com.example.work_order_service.entity.WorkOrderServiceLineTechnicianId;
import com.example.work_order_service.enums.WorkOrderServiceStatus;
import com.example.work_order_service.exception.ApiException;
import com.example.work_order_service.exception.ErrorCode;
import com.example.work_order_service.integration.client.BookingClient;
import com.example.work_order_service.integration.client.StaffScheduleClient;
import com.example.work_order_service.integration.contract.BookingContract;
import com.example.work_order_service.integration.contract.ServiceApiResponse;
import com.example.work_order_service.integration.contract.StaffScheduleContract;
import com.example.work_order_service.repository.WorkOrderServiceLineTechnicianRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

/**
 * Kiểm chứng ràng buộc cứng khi phân công kỹ thuật viên.
 *
 * <p>Ba quy tắc được kiểm tra:
 *
 * <ol>
 *   <li>Thợ phải có ca làm việc phủ hết khung giờ của dòng dịch vụ.</li>
 *   <li>Thợ không được bận (trùng giờ với phiếu khác).</li>
 *   <li>Khung giờ của các dòng trong cùng báo giá phải nối tiếp nhau.</li>
 * </ol>
 */
@ExtendWith(MockitoExtension.class)
class MechanicSchedulingServiceTest {

    private static final ZoneId GARAGE_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    /** 2026-12-01 08:00 giờ VN = 01:00Z. */
    private static final Instant MORNING_START = Instant.parse("2026-12-01T01:00:00Z");
    private static final Instant MORNING_END = Instant.parse("2026-12-01T03:00:00Z");
    private static final Instant AFTERNOON_START = Instant.parse("2026-12-01T06:00:00Z");
    private static final Instant AFTERNOON_END = Instant.parse("2026-12-01T09:00:00Z");

    @Mock
    private StaffScheduleClient staffScheduleClient;

    @Mock
    private BookingClient bookingClient;

    @Mock
    private WorkOrderServiceLineTechnicianRepository technicianRepository;

    private MechanicSchedulingService service;

    @BeforeEach
    void setUp() {
        service = new MechanicSchedulingService(
                staffScheduleClient, bookingClient, technicianRepository, GARAGE_ZONE);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Ca làm việc
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("Thợ có ca phủ hết khung giờ → được phép")
    void allowsTechnicianOnShift() {
        UUID staffId = UUID.randomUUID();
        stubSchedule(staffId, MORNING_START, MORNING_END);

        assertDoesNotThrow(() -> service.requireWithinShift(
                staffId, new MechanicSchedulingService.PlannedWindow(MORNING_START, MORNING_END)));
    }

    @Test
    @DisplayName("Thợ không có ca nào trong khung giờ → từ chối")
    void rejectsTechnicianWithoutShift() {
        UUID staffId = UUID.randomUUID();
        stubSchedule(staffId, AFTERNOON_START, AFTERNOON_END);

        ApiException exception = assertThrows(ApiException.class, () -> service.requireWithinShift(
                staffId, new MechanicSchedulingService.PlannedWindow(MORNING_START, MORNING_END)));

        assertEquals(ErrorCode.STAFF_OUTSIDE_SHIFT, exception.getErrorCode());
    }

    @Test
    @DisplayName("Ca chỉ phủ một phần khung giờ → từ chối")
    void rejectsPartialShiftCoverage() {
        UUID staffId = UUID.randomUUID();
        // Ca 01:00Z–02:00Z chỉ phủ nửa đầu khung giờ 01:00Z–03:00Z.
        stubSchedule(staffId, MORNING_START, Instant.parse("2026-12-01T02:00:00Z"));

        ApiException exception = assertThrows(ApiException.class, () -> service.requireWithinShift(
                staffId, new MechanicSchedulingService.PlannedWindow(MORNING_START, MORNING_END)));

        assertEquals(ErrorCode.STAFF_OUTSIDE_SHIFT, exception.getErrorCode());
    }

    @Test
    @DisplayName("Hai ca liền nhau phủ trọn khung giờ → được phép")
    void acceptsTwoContiguousShiftsCoveringWindow() {
        UUID staffId = UUID.randomUUID();
        stubSchedule(staffId,
                MORNING_START, Instant.parse("2026-12-01T02:00:00Z"),
                Instant.parse("2026-12-01T02:00:00Z"), MORNING_END);

        assertDoesNotThrow(() -> service.requireWithinShift(
                staffId, new MechanicSchedulingService.PlannedWindow(MORNING_START, MORNING_END)));
    }

    @Test
    @DisplayName("Hai ca có khoảng trống ở giữa → từ chối")
    void rejectsGapBetweenShifts() {
        UUID staffId = UUID.randomUUID();
        stubSchedule(staffId,
                MORNING_START, Instant.parse("2026-12-01T01:30:00Z"),
                Instant.parse("2026-12-01T02:30:00Z"), MORNING_END);

        ApiException exception = assertThrows(ApiException.class, () -> service.requireWithinShift(
                staffId, new MechanicSchedulingService.PlannedWindow(MORNING_START, MORNING_END)));

        assertEquals(ErrorCode.STAFF_OUTSIDE_SHIFT, exception.getErrorCode());
    }

    @Test
    @DisplayName("Ca không phủ tới cuối khung giờ → từ chối")
    void rejectsShiftEndingBeforeWindowEnd() {
        UUID staffId = UUID.randomUUID();
        stubSchedule(staffId, MORNING_START, Instant.parse("2026-12-01T02:59:59Z"));

        assertThrows(ApiException.class, () -> service.requireWithinShift(
                staffId, new MechanicSchedulingService.PlannedWindow(MORNING_START, MORNING_END)));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Xung đột giờ
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("Thợ đang bận ở phiếu khác → từ chối")
    void rejectsBusyTechnician() {
        UUID staffId = UUID.randomUUID();
        UUID otherLineId = UUID.randomUUID();
        when(technicianRepository.findConflictingAssignments(staffId, MORNING_START, MORNING_END))
                .thenReturn(List.of(conflict(staffId, otherLineId)));

        ApiException exception = assertThrows(ApiException.class, () -> service.requireNoTimeConflict(
                staffId,
                new MechanicSchedulingService.PlannedWindow(MORNING_START, MORNING_END),
                UUID.randomUUID()));

        assertEquals(ErrorCode.TECHNICIAN_TIME_CONFLICT, exception.getErrorCode());
    }

    @Test
    @DisplayName("Thợ bận ở chính dòng đang phân công → không phải xung đột")
    void ignoresConflictWithSameServiceLine() {
        UUID staffId = UUID.randomUUID();
        UUID lineId = UUID.randomUUID();
        when(technicianRepository.findConflictingAssignments(staffId, MORNING_START, MORNING_END))
                .thenReturn(List.of(conflict(staffId, lineId)));

        assertDoesNotThrow(() -> service.requireNoTimeConflict(
                staffId,
                new MechanicSchedulingService.PlannedWindow(MORNING_START, MORNING_END),
                lineId));
    }

    @Test
    @DisplayName("Thợ rảnh → không xung đột")
    void allowsIdleTechnician() {
        UUID staffId = UUID.randomUUID();
        when(technicianRepository.findConflictingAssignments(staffId, MORNING_START, MORNING_END))
                .thenReturn(List.of());

        assertDoesNotThrow(() -> service.requireNoTimeConflict(
                staffId,
                new MechanicSchedulingService.PlannedWindow(MORNING_START, MORNING_END),
                UUID.randomUUID()));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Khung giờ của dòng dịch vụ
    // ─────────────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("Các dòng trong báo giá nối tiếp nhau từ booking.startAt")
    void computesSequentialWindowsForSiblingLines() {
        WorkOrderServiceLine first = line(60);
        WorkOrderServiceLine second = line(90);
        WorkOrderServiceLine third = line(30);
        List<WorkOrderServiceLine> siblings = List.of(first, second, third);

        MechanicSchedulingService.PlannedWindow window =
                service.resolveWindow(MORNING_START, siblings, second);

        // Dòng 2 bắt đầu sau 60 phút của dòng 1, kéo dài 90 phút.
        assertEquals(MORNING_START.plusSeconds(3600), window.startAt());
        assertEquals(MORNING_START.plusSeconds(3600 + 5400), window.endAt());
    }

    @Test
    @DisplayName("Dòng đầu tiên bắt đầu đúng booking.startAt")
    void firstLineStartsAtBookingStart() {
        WorkOrderServiceLine first = line(45);
        List<WorkOrderServiceLine> siblings = List.of(first);

        MechanicSchedulingService.PlannedWindow window =
                service.resolveWindow(MORNING_START, siblings, first);

        assertEquals(MORNING_START, window.startAt());
        assertEquals(MORNING_START.plusSeconds(2700), window.endAt());
    }

    @Test
    @DisplayName("Thiếu thời điểm bắt đầu của booking → lỗi tích hợp")
    void rejectsMissingBookingStart() {
        WorkOrderServiceLine line = line(60);

        ApiException exception = assertThrows(ApiException.class,
                () -> service.resolveWindow(null, List.of(line), line));

        assertEquals(ErrorCode.INTEGRATION_SERVICE_UNAVAILABLE, exception.getErrorCode());
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Helpers
    // ─────────────────────────────────────────────────────────────────────────

    private void stubSchedule(UUID staffId, Instant... bounds) {
        List<StaffScheduleContract.Interval> intervals = new java.util.ArrayList<>();
        for (int index = 0; index + 1 < bounds.length; index += 2) {
            intervals.add(new StaffScheduleContract.Interval(bounds[index], bounds[index + 1]));
        }
        StaffScheduleContract contract =
                new StaffScheduleContract(staffId, List.of(new StaffScheduleContract.Day(intervals)));
        when(staffScheduleClient.getGarageSchedule(anyString(), anyString()))
                .thenReturn(new ServiceApiResponse<>(0, "Success", List.of(contract)));
    }

    private WorkOrderServiceLineTechnician conflict(UUID staffId, UUID serviceLineId) {
        WorkOrderServiceLineTechnician technician = new WorkOrderServiceLineTechnician();
        technician.setId(new WorkOrderServiceLineTechnicianId(serviceLineId, staffId));
        technician.setIsPrimary(Boolean.TRUE);
        return technician;
    }

    private WorkOrderServiceLine line(int durationMinutes) {
        WorkOrderServiceLine line = new WorkOrderServiceLine();
        line.setId(UUID.randomUUID());
        line.setDurationMinutes(durationMinutes);
        line.setStatus(WorkOrderServiceStatus.APPROVED);
        return line;
    }
}
