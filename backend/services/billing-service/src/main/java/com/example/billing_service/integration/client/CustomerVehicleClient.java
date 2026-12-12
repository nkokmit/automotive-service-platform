package com.example.billing_service.integration.client;

import com.example.billing_service.integration.contract.CustomerIdentityContract;
import com.example.billing_service.integration.contract.ServiceApiResponse;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;

import java.util.UUID;

/**
 * Client gọi customer-vehicle-service để ánh xạ tài khoản đăng nhập → hồ sơ
 * khách hàng.
 *
 * <p>Endpoint `/internal/**` chỉ dành cho service-to-service (token dịch vụ),
 * không route qua api-gateway - xem `InternalCustomerVehicleController` bên
 * customer-vehicle-service.
 */
@FeignClient(
        contextId = "customer-vehicle-client",
        name = "customer-vehicle-service",
        url = "${app.integration.customer-vehicle-service-url:http://localhost:8082}",
        configuration = CustomerVehicleClientConfig.class
)
public interface CustomerVehicleClient {

    @GetMapping("/internal/customers/by-user/{userId}")
    ServiceApiResponse<CustomerIdentityContract> getCustomerByUserId(@PathVariable UUID userId);
}
