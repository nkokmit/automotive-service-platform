package com.example.inventory_service.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public record ServiceQuoteResponse(
        UUID serviceId,
        String serviceName,
        String brand,
        String model,
        BigDecimal unitPrice,
        Integer durationMinutes,
        Integer requiredTechs,
        /**
         * Số tháng bảo hành của dịch vụ (0 = không bảo hành).
         *
         * <p>Được work-order-service snapshot vào dòng dịch vụ của Work Order
         * để sinh phiếu bảo hành khi phiếu hoàn thành.
         */
        @JsonProperty("warranty_months") Integer warrantyMonths,
        Boolean isActive,
        String pricingSource,
        String bomSource,
        List<ServiceQuotePartResponse> bomParts
) {
}
