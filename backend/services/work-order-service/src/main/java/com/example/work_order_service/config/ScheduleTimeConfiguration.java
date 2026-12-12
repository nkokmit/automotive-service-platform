package com.example.work_order_service.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.DateTimeException;
import java.time.ZoneId;

/**
 * Múi giờ dùng để tra cứu lịch làm việc.
 *
 * <p>Phải khớp với {@code staff-service} - cùng một {@code app.schedule-zone-id}
 * trong {@code .env} - vì khung giờ của phiếu được quy đổi sang ngày theo múi
 * giờ này trước khi hỏi staff-service.
 */
@Configuration
public class ScheduleTimeConfiguration {

    @Bean
    ZoneId scheduleZoneId(@Value("${app.schedule-zone-id:${SCHEDULE_ZONE_ID:Asia/Ho_Chi_Minh}}") String scheduleZoneId) {
        try {
            return ZoneId.of(scheduleZoneId);
        } catch (DateTimeException exception) {
            throw new IllegalStateException("app.schedule-zone-id must be a valid IANA timezone", exception);
        }
    }
}
