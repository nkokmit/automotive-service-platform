package com.example.work_order_service.integration.client;

import com.example.work_order_service.integration.contract.ServiceApiResponse;
import com.example.work_order_service.integration.contract.StaffScheduleContract;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

import java.util.List;

/**
 * Gọi API nội bộ của staff-service bằng token dịch vụ (không forward JWT của
 * khách, nên khách không cần authority {@code INTERNAL_STAFF_CAPACITY_READ}).
 *
 * <p>Endpoint trả về các khoảng làm việc đã trừ nghỉ phép và ngoại lệ lịch
 * trình - dùng để kiểm tra kỹ thuật viên có thực sự làm việc trong khung giờ
 * của phiếu hay không.
 */
@FeignClient(
        name = "staff-service",
        contextId = "workOrderStaffScheduleClient",
        url = "${app.integration.staff-service-url:http://localhost:8083}",
        configuration = StaffScheduleClientConfig.class
)
public interface StaffScheduleClient {

    @GetMapping("/internal/schedules")
    ServiceApiResponse<List<StaffScheduleContract>> getGarageSchedule(
            @RequestParam("from") String from,
            @RequestParam("to") String to);
}
