package com.example.billing_service.integration.contract;

import java.util.UUID;

/**
 * Hồ sơ khách hàng tương ứng với một tài khoản đăng nhập.
 *
 * <p>Khớp `CustomerIdentityResponse.java` của customer-vehicle-service.
 *
 * <p>Chỉ cần {@code customerId} và {@code isActive}: billing-service dùng
 * {@code customerId} để lọc hóa đơn của chính khách, còn {@code isActive} để
 * chặn hồ sơ đã bị vô hiệu hoá (giống work-order-service).
 */
public record CustomerIdentityContract(
        UUID customerId,
        Boolean isActive
) {
}
