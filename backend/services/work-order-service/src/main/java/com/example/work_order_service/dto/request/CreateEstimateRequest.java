package com.example.work_order_service.dto.request;

import com.example.work_order_service.enums.EstimateType;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record CreateEstimateRequest(
        @NotNull EstimateType type,
        @Size(max = 5000) String note
) {
    public CreateEstimateRequest(EstimateType type) {
        this(type, null);
    }
}
