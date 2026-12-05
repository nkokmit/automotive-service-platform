package com.example.work_order_service.service;

import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.entity.WorkOrderServiceLine;
import com.example.work_order_service.exception.ApiException;
import com.example.work_order_service.exception.ErrorCode;
import com.example.work_order_service.integration.client.BookingClient;
import com.example.work_order_service.integration.client.StaffScheduleClient;
import com.example.work_order_service.integration.contract.BookingContract;
import com.example.work_order_service.integration.contract.ServiceApiResponse;
import com.example.work_order_service.integration.contract.StaffScheduleContract;
import com.example.work_order_service.repository.WorkOrderServiceLineTechnicianRepository;
import feign.FeignException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Kiểm tra lịch trình khi phân công kỹ thuật viên — **ràng buộc cứng**.
 *
 * <p>Ba quy tắc được áp dụng:
 *
 * <ol>
 *   <li><b>Nhân viên phải là kỹ thuật viên</b> — không phân công tư vấn viên /
 *       thu ngân làm việc sửa chữa.</li>
 *   <li><b>Nhân viên phải có ca làm việc phủ hết khung giờ của phiếu</b> — không
 *       gán thợ đang nghỉ, đang nghỉ phép, hoặc ngoài ca.</li>
 *   <li><b>Nhân viên không được bận</b> — không gán trùng một thợ cho hai phiếu
 *       có khung giờ chồng lấn.</li>
 * </ol>
 *
 * <p>Quy tắc 1 và 2 là ràng buộc cứng (từ chối gán). Quy tắc 3 cũng cứng, nhưng
 * chỉ xét các dòng ở trạng thái {@code APPROVED}/{@code IN_PROGRESS} — dòng đã
 * {@code COMPLETED} không còn chiếm nhân lực.
 *
 * <p>Khung giờ của một dòng dịch vụ được tính như sau: bắt đầu tại
 * {@code booking.startAt}, mỗi dòng dịch vụ trong cùng báo giá nối tiếp nhau
 * theo thứ tự tạo, mỗi dòng chiếm {@code durationMinutes}. Đây là cùng cách
 * {@code booking-service} dựng chuỗi nhu cầu khi kiểm tra sức chứa, nên
 * lịch trình và sức chứa luôn nhất quán.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class MechanicSchedulingService {

    private static final Duration DEFAULT_LINE_DURATION = Duration.ofMinutes(60);

    private final StaffScheduleClient staffScheduleClient;
    private final BookingClient bookingClient;
    private final WorkOrderServiceLineTechnicianRepository technicianRepository;
    private final ZoneId scheduleZoneId;

    /**
     * Tính khung giờ dự kiến của dòng dịch vụ trong phạm vi một báo giá.
     *
     * <p>Các dòng trong cùng báo giá chạy nối tiếp nhau từ {@code booking.startAt}.
     * Dòng đang xét bắt đầu sau tổng thời lượng của các dòng đứng trước nó.
     *
     * @param bookingStart thời điểm bắt đầu của lịch hẹn
     * @param lines        các dòng dịch vụ của báo giá, đã sắp xếp theo thứ tự
     * @param target       dòng cần tính
     * @return khung giờ {@code [start, end)} của {@code target}
     */
    public PlannedWindow resolveWindow(Instant bookingStart, List<WorkOrderServiceLine> lines,
                                       WorkOrderServiceLine target) {
        if (bookingStart == null) {
            throw new ApiException(ErrorCode.INTEGRATION_SERVICE_UNAVAILABLE,
                    "Lịch hẹn không có thời điểm bắt đầu nên không xác định được ca làm việc");
        }
        Instant cursor = bookingStart;
        for (WorkOrderServiceLine line : lines) {
            Instant end = cursor.plus(durationOf(line));
            if (line.getId().equals(target.getId())) {
                return new PlannedWindow(cursor, end);
            }
            cursor = end;
        }
        // Dòng không nằm trong danh sách (dữ liệu lệch) — dùng khung tối thiểu.
        return new PlannedWindow(bookingStart, bookingStart.plus(durationOf(target)));
    }

    private Duration durationOf(WorkOrderServiceLine line) {
        Integer minutes = line.getDurationMinutes();
        if (minutes == null || minutes <= 0) {
            return DEFAULT_LINE_DURATION;
        }
        return Duration.ofMinutes(minutes);
    }

    /**
     * Lấy thời điểm bắt đầu của lịch hẹn từ Booking Service.
     */
    public Instant requireBookingStart(WorkOrder workOrder) {
        ServiceApiResponse<BookingContract> response;
        try {
            response = bookingClient.getBooking(workOrder.getBookingId());
        } catch (FeignException.NotFound exception) {
            throw new ApiException(ErrorCode.BOOKING_NOT_FOUND);
        } catch (FeignException exception) {
            throw new ApiException(ErrorCode.INTEGRATION_SERVICE_UNAVAILABLE,
                    "Không thể lấy lịch hẹn từ Booking Service");
        }
        BookingContract booking = response == null ? null : response.result();
        if (response == null || response.code() != 0 || booking == null
                || booking.startAt() == null) {
            throw new ApiException(ErrorCode.INTEGRATION_SERVICE_UNAVAILABLE,
                    "Booking Service trả về lịch hẹn không hợp lệ");
        }
        return booking.startAt();
    }

    /**
     * Kiểm tra kỹ thuật viên có **phủ hết** khung giờ cần làm việc hay không.
     *
     * <p>Dùng đúng thuật toán sweep tương tự {@code booking-service}: gộp các
     * khoảng ca làm việc của nhân viên rồi kiểm tra chúng phủ liên tục từ
     * {@code windowStart} tới {@code windowEnd}.
     *
     * @throws ApiException {@link ErrorCode#STAFF_OUTSIDE_SHIFT} nếu không phủ
     */
    public void requireWithinShift(UUID staffId, PlannedWindow window) {
        List<StaffScheduleContract.Interval> intervals =
                intervalsOf(fetchGarageSchedule(window.startAt(), window.endAt()), staffId);

        if (!coversFully(intervals, window)) {
            throw new ApiException(ErrorCode.STAFF_OUTSIDE_SHIFT,
                    "Kỹ thuật viên không có ca làm việc phủ hết khung giờ "
                            + window.startAt() + " → " + window.endAt());
        }
    }

    /**
     * Các khoảng ca của nhân viên trong khung giờ, đã sắp xếp.
     */
    public List<StaffScheduleContract.Interval> shiftsOf(UUID staffId, PlannedWindow window) {
        return intervalsOf(fetchGarageSchedule(window.startAt(), window.endAt()), staffId);
    }

    /**
     * Ca có phủ liên tục hết khung giờ hay không.
     *
     * <p>Sweep: duyệt các khoảng theo thứ tự thời gian, mở rộng mốc
     * {@code coveredUntil}. Nếu gặp khoảng trống giữa hai ca thì không phủ
     * liên tục → trả về {@code false}.
     */
    public boolean coversFully(List<StaffScheduleContract.Interval> intervals, PlannedWindow window) {
        if (intervals == null || intervals.isEmpty()) {
            return false;
        }
        Instant coveredUntil = window.startAt();
        for (StaffScheduleContract.Interval interval : intervals) {
            if (!interval.endAt().isAfter(coveredUntil)) {
                continue;
            }
            if (interval.startAt().isAfter(coveredUntil)) {
                // Có khoảng trống giữa hai ca → không phủ liên tục.
                break;
            }
            coveredUntil = interval.endAt();
            if (!coveredUntil.isBefore(window.endAt())) {
                return true;
            }
        }
        return false;
    }

    /**
     * Kiểm tra kỹ thuật viên có đang bận trong khung giờ hay không.
     *
     * <p>Bận = đang được phân công cho một dòng dịch vụ khác ở trạng thái
     * {@code APPROVED}/{@code IN_PROGRESS} có khung giờ chồng lấn.
     *
     * @param excludeServiceLineId dòng đang phân công (để không tự xung đột với chính nó)
     * @throws ApiException {@link ErrorCode#TECHNICIAN_TIME_CONFLICT} nếu đang bận
     */
    public void requireNoTimeConflict(UUID staffId, PlannedWindow window, UUID excludeServiceLineId) {
        List<com.example.work_order_service.entity.WorkOrderServiceLineTechnician> conflicts =
                technicianRepository.findConflictingAssignments(staffId, window.startAt(), window.endAt());
        boolean realConflict = conflicts.stream()
                .anyMatch(conflict -> excludeServiceLineId == null
                        || !excludeServiceLineId.equals(conflict.getServiceLineId()));
        if (realConflict) {
            throw new ApiException(ErrorCode.TECHNICIAN_TIME_CONFLICT,
                    "Kỹ thuật viên đang bận trong khung giờ "
                            + window.startAt() + " → " + window.endAt());
        }
    }

    /**
     * Gọi staff-service lấy lịch làm việc của cả xưởng trong khoảng ngày chứa
     * khung giờ.
     */
    private List<StaffScheduleContract> fetchGarageSchedule(Instant startAt, Instant endAt) {
        LocalDate from = startAt.atZone(scheduleZoneId).toLocalDate();
        LocalDate to = endAt.minusNanos(1).atZone(scheduleZoneId).toLocalDate();
        ServiceApiResponse<List<StaffScheduleContract>> response;
        try {
            response = staffScheduleClient.getGarageSchedule(from.toString(), to.toString());
        } catch (FeignException exception) {
            log.warn("Không lấy được lịch làm việc từ staff-service: {}", exception.getMessage());
            throw new ApiException(ErrorCode.INTEGRATION_SERVICE_UNAVAILABLE,
                    "Không thể lấy lịch làm việc từ Staff Service");
        }
        List<StaffScheduleContract> schedules = response == null ? null : response.result();
        if (response == null || response.code() != 0 || schedules == null) {
            throw new ApiException(ErrorCode.INTEGRATION_SERVICE_UNAVAILABLE,
                    "Staff Service trả về lịch làm việc không hợp lệ");
        }
        return schedules;
    }

    /** Gom các khoảng ca của một nhân viên, đã sắp xếp theo thời gian. */
    private List<StaffScheduleContract.Interval> intervalsOf(
            List<StaffScheduleContract> schedules,
            UUID staffId
    ) {
        Map<UUID, List<StaffScheduleContract.Interval>> byStaff = new HashMap<>();
        for (StaffScheduleContract schedule : schedules) {
            if (schedule == null || schedule.staffId() == null || schedule.days() == null) {
                continue;
            }
            List<StaffScheduleContract.Interval> collected = new ArrayList<>();
            for (StaffScheduleContract.Day day : schedule.days()) {
                if (day == null || day.intervals() == null) {
                    continue;
                }
                for (StaffScheduleContract.Interval interval : day.intervals()) {
                    if (interval == null || interval.startAt() == null || interval.endAt() == null
                            || !interval.startAt().isBefore(interval.endAt())) {
                        continue;
                    }
                    collected.add(interval);
                }
            }
            byStaff.put(schedule.staffId(), collected);
        }
        List<StaffScheduleContract.Interval> intervals = byStaff.getOrDefault(staffId, List.of());
        return intervals.stream()
                .sorted(Comparator.comparing(StaffScheduleContract.Interval::startAt)
                        .thenComparing(StaffScheduleContract.Interval::endAt))
                .toList();
    }

    /**
     * Khung giờ dự kiến {@code [startAt, endAt)} mà một dòng dịch vụ chiếm của
     * kỹ thuật viên.
     */
    public record PlannedWindow(Instant startAt, Instant endAt) {
    }
}
