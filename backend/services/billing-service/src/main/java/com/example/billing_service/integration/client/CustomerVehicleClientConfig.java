package com.example.billing_service.integration.client;

import com.example.billing_service.integration.support.ServiceTokenProvider;
import feign.RequestInterceptor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;

import java.time.Clock;
import java.util.List;

/**
 * Cấu hình token dịch vụ cho các lệnh gọi customer-vehicle-service.
 *
 * <p>Token ký bằng `jwt.secret` (HS256) — cùng khoá mà user-service dùng —
 * và mang claim `authorities` chứa đúng các quyền nội bộ cần thiết.
 */
public class CustomerVehicleClientConfig {

    @Bean
    public RequestInterceptor customerVehicleServiceTokenInterceptor(@Value("${jwt.secret}") String secret) {
        ServiceTokenProvider provider = new ServiceTokenProvider(
                secret,
                "billing-service",
                List.of("INTERNAL_CUSTOMER_READ"),
                Clock.systemUTC());
        return template -> template.header("Authorization", "Bearer " + provider.getToken());
    }
}
