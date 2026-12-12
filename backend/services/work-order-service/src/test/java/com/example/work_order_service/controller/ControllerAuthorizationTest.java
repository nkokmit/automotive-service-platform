package com.example.work_order_service.controller;

import org.junit.jupiter.api.Test;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;

import java.lang.reflect.Method;
import java.util.Arrays;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

class ControllerAuthorizationTest {

    private static final Pattern QUOTED_PERMISSION = Pattern.compile("'([A-Z_]+)'");

    private static final Set<String> WORK_ORDER_PERMISSIONS = Set.of(
            "WORK_ORDER_READ",
            "STAFF_SCHEDULE_READ",
            "WORK_ORDER_CREATE",
            "WORK_ORDER_DIAGNOSIS_START",
            "WORK_ORDER_COMPLETE",
            "WORK_ORDER_COMPLETE_FORCE",
            "WORK_ORDER_CANCEL",
            "WORK_ORDER_DELETE",
            "ESTIMATE_READ",
            "ESTIMATE_CREATE",
            "ESTIMATE_UPDATE",
            "ESTIMATE_DELETE",
            "ESTIMATE_SUBMIT",
            "ESTIMATE_DECISION_RECORD",
            "ESTIMATE_READ_SELF",
            "ESTIMATE_DECISION_SELF",
            "SERVICE_LINE_ASSIGN",
            "SERVICE_LINE_READ_ASSIGNED",
            "SERVICE_LINE_START",
            "SERVICE_LINE_COMPLETE",
            "SERVICE_LINE_COMPLETE_FORCE",
            "PART_ISSUE",
            "PART_RELEASE");

    private static final Set<Class<?>> API_CONTROLLERS = Set.of(
            WorkOrderController.class,
            EstimateController.class,
            WorkOrderPartController.class,
            WorkOrderServiceLineController.class);

    @Test
    void everyApiEndpointRequiresADeclaredPermission() {
        Set<String> actualPermissions = API_CONTROLLERS.stream()
                .flatMap(controller -> Arrays.stream(controller.getDeclaredMethods()))
                .filter(ControllerAuthorizationTest::isApiEndpoint)
                .flatMap(method -> requiredPermissions(method).stream())
                .collect(java.util.stream.Collectors.toSet());

        assertThat(actualPermissions).containsExactlyInAnyOrderElementsOf(WORK_ORDER_PERMISSIONS);
    }

    /**
     * Đọc các quyền từ {@code hasAuthority('X')} hoặc {@code hasAnyAuthority('X', 'Y', ...)}.
     */
    private Set<String> requiredPermissions(Method method) {
        PreAuthorize authorization = method.getAnnotation(PreAuthorize.class);
        assertThat(authorization)
                .as("%s.%s must have method-level permission authorization",
                        method.getDeclaringClass().getSimpleName(), method.getName())
                .isNotNull();
        String expression = authorization.value();
        assertThat(expression).matches(
                "hasAuthority\\('[A-Z_]+'\\)|hasAnyAuthority\\('[A-Z_]+'(, '[A-Z_]+')*\\)");

        Matcher matcher = QUOTED_PERMISSION.matcher(expression);
        Set<String> permissions = new java.util.LinkedHashSet<>();
        while (matcher.find()) {
            permissions.add(matcher.group(1));
        }
        return permissions;
    }

    private static boolean isApiEndpoint(Method method) {
        return method.isAnnotationPresent(GetMapping.class)
                || method.isAnnotationPresent(PostMapping.class)
                || method.isAnnotationPresent(PutMapping.class)
                || method.isAnnotationPresent(PatchMapping.class)
                || method.isAnnotationPresent(DeleteMapping.class)
                || method.isAnnotationPresent(RequestMapping.class);
    }
}
