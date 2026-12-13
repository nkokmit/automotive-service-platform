package com.example.work_order_service.service;

import com.example.work_order_service.dto.response.WarrantyCertificatePageResponse;
import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.entity.WorkOrderServiceLine;
import com.example.work_order_service.enums.WarrantyStatus;
import org.springframework.security.oauth2.jwt.Jwt;

import java.util.List;
import java.util.UUID;

/**
 * Nghiệp vụ phiếu bảo hành.
 *
 * <p>Phiếu bảo hành là chứng nhận cho hạng mục dịch vụ đã hoàn thành: mỗi dòng
 * dịch vụ có hạn bảo hành (> 0 tháng) sinh đúng một phiếu, kèm mốc hết hạn
 * tính từ thời điểm hoàn thành.
 */
public interface WarrantyCertificateService {

    /**
     * Sinh phiếu bảo hành cho các dòng dịch vụ đã hoàn thành của một phiếu.
     *
     * <p>Được gọi trong cùng transaction với việc chuyển trạng thái Work
     * Order sang {@code PENDING_PAYMENT}. Dòng dịch vụ không có bảo hành
     * ({@code warrantyMonths <= 0}) bị bỏ qua. Gọi lại với cùng dòng dịch vụ
     * không tạo phiếu trùng (UNIQUE {@code service_line_id}).
     *
     * @return số phiếu bảo hành đã tạo
     */
    int issueCertificates(WorkOrder workOrder, List<WorkOrderServiceLine> completedServiceLines);

    /**
     * Danh sách phiếu bảo hành của khách hàng đang đăng nhập.
     */
    WarrantyCertificatePageResponse getMyCertificates(Jwt jwt, int page, int size);

    /**
     * Danh sách phiếu bảo hành của cửa hàng (quản trị).
     *
     * @param status lọc theo trạng thái, null = không lọc
     */
    WarrantyCertificatePageResponse listAll(
            WarrantyStatus status,
            int page,
            int size);
}