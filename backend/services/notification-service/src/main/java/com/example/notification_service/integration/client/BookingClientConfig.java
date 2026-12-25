package com.example.notification_service.integration.client;

import com.example.notification_service.integration.support.ServiceTokenProvider;
import feign.RequestInterceptor;
import org.springframework.context.annotation.Bean;

import java.time.Clock;
import java.util.List;

public class BookingClientConfig {

    @Bean
    public RequestInterceptor bookingServiceTokenInterceptor(
            @org.springframework.beans.factory.annotation.Value("${jwt.secret}") String secret) {
        ServiceTokenProvider provider = new ServiceTokenProvider(
                secret,
                "notification-service",
                List.of("BOOKING_READ"),
                Clock.systemUTC()
        );
        return template -> template.header("Authorization", "Bearer " + provider.getToken());
    }
}
