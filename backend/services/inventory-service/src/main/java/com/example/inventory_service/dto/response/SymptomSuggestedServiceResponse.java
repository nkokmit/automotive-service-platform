package com.example.inventory_service.dto.response;

import java.math.BigDecimal;
import java.util.UUID;

public record SymptomSuggestedServiceResponse(
        UUID serviceId,
        String serviceCode,
        String serviceName,
        String categoryName,
        String suggestionType,
        Integer priority,
        String reason,
        String matchedSymptomCode,
        String matchedSymptomName,
        BigDecimal unitPrice,
        Integer durationMinutes,
        String pricingSource
) {
}
