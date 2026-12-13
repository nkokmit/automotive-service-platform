package com.example.work_order_service.integration.contract;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public record InternalServiceQuoteContract(
        UUID serviceId,
        String serviceName,
        String brand,
        String model,
        BigDecimal unitPrice,
        Integer durationMinutes,
        Integer requiredTechs,
        /**
         * Số tháng bảo hành của dịch vụ (0 = không bảo hành).
         */
        @JsonProperty("warranty_months") Integer warrantyMonths,
        Boolean isActive,
        String pricingSource,
        String bomSource,
        List<InternalServiceQuotePartContract> bomParts
) {
    /**
     * Constructor tương thích ngược: catalog không có hạn bảo hành.
     *
     * <p>Giữ lại để các nơi gọi cũ không phải sửa; dịch vụ không khai báo bảo
     * hành thì mặc định là không bảo hành.
     */
    public InternalServiceQuoteContract(
            UUID serviceId,
            String serviceName,
            String brand,
            String model,
            BigDecimal unitPrice,
            Integer durationMinutes,
            Integer requiredTechs,
            Boolean isActive,
            String pricingSource,
            String bomSource,
            List<InternalServiceQuotePartContract> bomParts
    ) {
        this(serviceId, serviceName, brand, model, unitPrice, durationMinutes,
                requiredTechs, 0, isActive, pricingSource, bomSource, bomParts);
    }
}
