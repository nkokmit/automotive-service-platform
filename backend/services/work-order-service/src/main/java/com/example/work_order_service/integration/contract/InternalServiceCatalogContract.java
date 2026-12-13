package com.example.work_order_service.integration.contract;

import com.fasterxml.jackson.annotation.JsonProperty;

import java.math.BigDecimal;
import java.util.UUID;

public record InternalServiceCatalogContract(
        UUID id,
        String name,
        @JsonProperty("duration_minutes") Integer durationMinutes,
        @JsonProperty("required_techs") Integer requiredTechs,
        BigDecimal baseLaborPrice,
        /**
         * Số tháng bảo hành của dịch vụ (0 = không bảo hành).
         *
         * <p>Được snapshot vào dòng dịch vụ của Work Order để sinh phiếu bảo
         * hành khi phiếu hoàn thành.
         */
        @JsonProperty("warranty_months") Integer warrantyMonths,
        Boolean isActive
) {
    /**
     * Hạn bảo hành an toàn khi catalog không trả về trường này.
     */
    public int warrantyMonthsOrZero() {
        return warrantyMonths == null ? 0 : warrantyMonths;
    }

    /**
     * Constructor tương thích ngược: catalog không có hạn bảo hành.
     *
     * <p>Giữ lại để các nơi gọi cũ (test, code chưa cần bảo hành) không phải
     * sửa; dịch vụ không khai báo bảo hành thì mặc định là không bảo hành.
     */
    public InternalServiceCatalogContract(
            UUID id,
            String name,
            Integer durationMinutes,
            Integer requiredTechs,
            BigDecimal baseLaborPrice,
            Boolean isActive
    ) {
        this(id, name, durationMinutes, requiredTechs, baseLaborPrice, 0, isActive);
    }
}
