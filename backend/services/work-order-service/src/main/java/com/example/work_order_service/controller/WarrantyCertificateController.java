package com.example.work_order_service.controller;

import com.example.work_order_service.common.ApiResponse;
import com.example.work_order_service.dto.response.WarrantyCertificatePageResponse;
import com.example.work_order_service.enums.WarrantyStatus;
import com.example.work_order_service.service.WarrantyCertificateService;
import io.swagger.v3.oas.annotations.Operation;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * API phiếu bảo hành.
 *
 * <p>Hai nhóm người dùng:
 * <ul>
 *   <li>Khách hàng: xem phiếu bảo hành của chính mình.</li>
 *   <li>Quản trị: xem toàn bộ phiếu bảo hành của cửa hàng.</li>
 * </ul>
 *
 * <p>Phiếu bảo hành được sinh tự động khi Work Order hoàn thành - không có
 * API tạo/xoá: hạn bảo hành là cam kết đã ghi, không sửa tay được.
 */
@RestController
@RequestMapping("/api/warranty-certificates")
@RequiredArgsConstructor
public class WarrantyCertificateController {

    private final WarrantyCertificateService warrantyService;

    @GetMapping("/me")
    @PreAuthorize("hasAuthority('WARRANTY_READ_SELF')")
    @Operation(summary = "Danh sách phiếu bảo hành của tôi",
            description = "Chỉ trả phiếu bảo hành thuộc khách hàng đang đăng nhập.")
    public ApiResponse<WarrantyCertificatePageResponse> getMyCertificates(
            @AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return ApiResponse.success(warrantyService.getMyCertificates(jwt, page, size));
    }

    @GetMapping
    @PreAuthorize("hasAuthority('WARRANTY_READ')")
    @Operation(summary = "Danh sách phiếu bảo hành của cửa hàng",
            description = "Dành cho quản trị. Có thể lọc theo trạng thái ACTIVE/EXPIRED.")
    public ApiResponse<WarrantyCertificatePageResponse> listAll(
            @RequestParam(required = false) WarrantyStatus status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size
    ) {
        return ApiResponse.success(warrantyService.listAll(status, page, size));
    }
}