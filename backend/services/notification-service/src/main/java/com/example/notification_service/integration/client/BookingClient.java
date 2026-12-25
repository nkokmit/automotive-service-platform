package com.example.notification_service.integration.client;

import com.example.notification_service.integration.contract.BookingDetailResponse;
import com.example.notification_service.integration.contract.ServiceApiResponse;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.util.UUID;

/**
 * Đọc chi tiết lịch hẹn để lấy tên dịch vụ thật thay vì UUID trong thông báo.
 * Dùng endpoints staff (service token có `BOOKING_READ`).
 */
@FeignClient(
        name = "booking-service",
        url = "${app.integration.booking-service-url:http://booking-service:8085}",
        configuration = BookingClientConfig.class
)
public interface BookingClient {

    @GetMapping("/api/staff/bookings/{bookingId}")
    ServiceApiResponse<BookingDetailResponse> getBooking(@PathVariable UUID bookingId);
}
