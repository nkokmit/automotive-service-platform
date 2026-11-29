package com.example.work_order_service.integration.contract;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Lịch tổng hợp theo từng nhân viên từ staff-service
 * ({@code GET /internal/schedules}).
 *
 * <p>Các khoảng đã được staff-service trừ sẵn ngày nghỉ và ngoại lệ lịch
 * trình, nên chỉ cần kiểm tra "nhân viên có phủ hết khung giờ cần làm việc
 * hay không".
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record StaffScheduleContract(UUID staffId, List<Day> days) {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Day(List<Interval> intervals) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Interval(Instant startAt, Instant endAt) {
    }
}
