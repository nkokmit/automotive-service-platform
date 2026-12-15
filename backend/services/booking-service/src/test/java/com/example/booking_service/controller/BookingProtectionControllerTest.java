package com.example.booking_service.controller;

import com.example.booking_service.dto.request.BookingCreateRequest;
import com.example.booking_service.exception.ApiException;
import com.example.booking_service.exception.ErrorCode;
import com.example.booking_service.exception.GlobalExceptionHandler;
import com.example.booking_service.service.BookingAvailabilityService;
import com.example.booking_service.service.CustomerBookingService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class BookingProtectionControllerTest {
    private final CustomerBookingService service = mock(CustomerBookingService.class);
    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.standaloneSetup(new BookingController(mock(BookingAvailabilityService.class), service))
                .setCustomArgumentResolvers(new org.springframework.security.web.method.annotation.AuthenticationPrincipalArgumentResolver())
                .setControllerAdvice(new GlobalExceptionHandler()).build();
    }

    private String body(String key) {
        return """
                {"startAt":"%s","serviceIds":["%s"],"licensePlate":"51A-12345","idempotencyKey":"%s"}
                """.formatted(Instant.now().plusSeconds(3600), UUID.randomUUID(), key);
    }

    @Test
    void invalidKeyIsRejectedBeforeService() throws Exception {
        mvc.perform(post("/api/bookings").contentType(MediaType.APPLICATION_JSON).content(body(" ")))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value(1000));
        verifyNoInteractions(service);
    }

    @Test
    void creationRateLimitReturns429() throws Exception {
        when(service.create(any(BookingCreateRequest.class), any()))
                .thenThrow(new ApiException(ErrorCode.BOOKING_RATE_LIMIT_EXCEEDED));
        mvc.perform(post("/api/bookings").contentType(MediaType.APPLICATION_JSON).content(body("valid-key")))
                .andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.code").value(5005));
    }

    @Test
    void businessConflictsReturn409() throws Exception {
        for (ErrorCode code : new ErrorCode[]{ErrorCode.BOOKING_ACTIVE_LIMIT_EXCEEDED,
                ErrorCode.BOOKING_VEHICLE_TIME_CONFLICT, ErrorCode.BOOKING_IDEMPOTENCY_CONFLICT}) {
            when(service.create(any(BookingCreateRequest.class), any())).thenThrow(new ApiException(code));
            mvc.perform(post("/api/bookings").contentType(MediaType.APPLICATION_JSON).content(body("valid-key")))
                    .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value(code.getCode()));
        }
    }
}