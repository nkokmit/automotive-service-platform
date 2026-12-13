package com.example.work_order_service.dto.response;

import java.util.List;

/**
 * Trang kết quả danh sách phiếu bảo hành.
 *
 * <p>Shape giống {@link FeedbackEligiblePageResponse} để frontend dùng chung
 * một kiểu phân trang.
 */
public record WarrantyCertificatePageResponse(
        List<WarrantyCertificateResponse> items,
        int page,
        int size,
        long totalElements,
        int totalPages
) {
    public WarrantyCertificatePageResponse {
        items = List.copyOf(items);
    }
}