package com.example.work_order_service.dto.request;

import jakarta.validation.constraints.Size;

public record UpdateEstimateNoteRequest(
        @Size(max = 5000) String note
) {
}