package com.example.work_order_service.service;

import com.example.work_order_service.dto.request.CreateWorkOrderRequest;
import com.example.work_order_service.dto.response.WorkOrderPageResponse;
import com.example.work_order_service.dto.response.WorkOrderResponse;
import com.example.work_order_service.enums.WorkOrderStatus;
import org.springframework.security.oauth2.jwt.Jwt;

import java.time.Instant;
import java.util.UUID;

public interface WorkOrderService {

    WorkOrderCreateResult create(CreateWorkOrderRequest request, Jwt jwt);

    WorkOrderResponse startDiagnosis(UUID id, Jwt jwt);

    WorkOrderResponse complete(UUID id, Jwt jwt);

    /**
     * Hoàn thành phiếu sửa chữa thay kỹ thuật viên - đóng nốt các hạng mục
     * chưa được đánh dấu hoàn thành.
     *
     * <p>Dành cho tư vấn viên (role SERVICE_ADVISOR) khi kỹ thuật viên đã thực
     * hiện xong nhưng chưa cập nhật hệ thống. Yêu cầu authority
     * {@code WORK_ORDER_COMPLETE_FORCE}.
     */
    WorkOrderResponse completeForce(UUID id, Jwt jwt);

    WorkOrderResponse cancel(UUID id, Jwt jwt);

    /**
     * Xoá phiếu sửa chữa (chỉ khi phiếu chưa bắt đầu sửa xe).
     *
     * <p>Yêu cầu authority {@code WORK_ORDER_DELETE}.
     */
    void delete(UUID id, Jwt jwt);

    WorkOrderResponse get(UUID id);

    WorkOrderPageResponse search(
            WorkOrderStatus status,
            UUID customerId,
            UUID vehicleId,
            UUID bookingId,
            UUID assignedTechId,
            Instant fromInclusive,
            Instant toExclusive,
            int page,
            int size
    );
}
