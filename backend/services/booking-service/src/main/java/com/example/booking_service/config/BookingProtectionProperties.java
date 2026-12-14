package com.example.booking_service.config;

import jakarta.validation.constraints.Min;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;
import org.springframework.validation.annotation.Validated;

@Component
@ConfigurationProperties(prefix = "app.booking.protection")
@Validated
public class BookingProtectionProperties {
    @Min(1)
    private int maxActive = 3;
    @Min(1)
    private int maxCreations = 5;
    @Min(1)
    private int windowSeconds = 600;

    public int getMaxActive() { return maxActive; }
    public void setMaxActive(int maxActive) { this.maxActive = maxActive; }
    public int getMaxCreations() { return maxCreations; }
    public void setMaxCreations(int maxCreations) { this.maxCreations = maxCreations; }
    public int getWindowSeconds() { return windowSeconds; }
    public void setWindowSeconds(int windowSeconds) { this.windowSeconds = windowSeconds; }
}