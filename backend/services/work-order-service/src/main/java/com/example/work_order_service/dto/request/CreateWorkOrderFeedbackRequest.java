package com.example.work_order_service.dto.request;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * Đánh giá một phiếu sửa chữa.
 *
 * <p>{@code rating} là điểm TỔNG của cả phiếu và vẫn bắt buộc như trước.
 * {@code serviceRatings} là phần bổ sung: chấm riêng từng dòng dịch vụ đã hoàn
 * thành, dành cho khách muốn nói rõ hài lòng dịch vụ này nhưng không hài lòng
 * dịch vụ khác. Có thể bỏ trống hoặc chỉ chấm một vài dòng.
 */
public record CreateWorkOrderFeedbackRequest(
        @NotNull @Min(1) @Max(5) Integer rating,
        @Size(max = 1000) String comment,
        @Size(max = 50) List<@Valid ServiceRating> serviceRatings
) {

    public record ServiceRating(
            @NotNull UUID serviceLineId,
            @NotNull @Min(1) @Max(5) Integer rating
    ) {
    }
}
