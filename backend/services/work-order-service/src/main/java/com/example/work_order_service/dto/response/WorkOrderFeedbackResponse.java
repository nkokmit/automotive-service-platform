package com.example.work_order_service.dto.response;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Kết quả gửi đánh giá.
 *
 * <p>{@code rating} là điểm tổng của phiếu; {@code serviceRatings} là các điểm
 * riêng theo từng dòng dịch vụ (rỗng nếu khách chỉ chấm tổng).
 */
public record WorkOrderFeedbackResponse(
        UUID id,
        UUID workOrderId,
        Integer rating,
        String comment,
        Instant createdAt,
        List<ServiceRatingResponse> serviceRatings
) {

    public record ServiceRatingResponse(
            UUID serviceLineId,
            UUID serviceId,
            String serviceName,
            Integer rating
    ) {
    }
}
