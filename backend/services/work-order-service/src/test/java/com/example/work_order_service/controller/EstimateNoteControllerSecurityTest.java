package com.example.work_order_service.controller;

import com.example.work_order_service.dto.request.UpdateEstimateNoteRequest;
import com.example.work_order_service.service.EstimateService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.reset;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

@SpringJUnitConfig(EstimateNoteControllerSecurityTest.TestConfig.class)
class EstimateNoteControllerSecurityTest {

    @Autowired
    private EstimateController controller;
    @Autowired
    private EstimateService service;

    @BeforeEach
    void setUp() {
        reset(service);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void customersAndReadOnlyStaffCannotChangeNote() {
        for (String permission : List.of("ESTIMATE_READ_SELF", "ESTIMATE_DECISION_SELF", "ESTIMATE_READ")) {
            SecurityContextHolder.getContext().setAuthentication(
                    UsernamePasswordAuthenticationToken.authenticated(
                            "user", null, List.of(new SimpleGrantedAuthority(permission))));
            assertThrows(AccessDeniedException.class,
                    () -> controller.updateNote(UUID.randomUUID(), new UpdateEstimateNoteRequest("Ghi chú")));
        }
        verifyNoInteractions(service);
    }

    @Test
    void staffWithEstimateUpdatePermissionCanSaveNote() {
        SecurityContextHolder.getContext().setAuthentication(
                UsernamePasswordAuthenticationToken.authenticated(
                        "user", null, List.of(new SimpleGrantedAuthority("ESTIMATE_UPDATE"))));
        UUID estimateId = UUID.randomUUID();

        controller.updateNote(estimateId, new UpdateEstimateNoteRequest("Má phanh đã mòn."));

        verify(service).updateNote(estimateId, "Má phanh đã mòn.");
    }

    @Configuration(proxyBeanMethods = false)
    @EnableMethodSecurity
    static class TestConfig {
        @Bean
        EstimateService estimateService() {
            return mock(EstimateService.class);
        }

        @Bean
        EstimateController estimateController(EstimateService service) {
            return new EstimateController(service);
        }
    }
}