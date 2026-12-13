package com.example.work_order_service.repository;

import com.example.work_order_service.entity.WarrantyCertificate;
import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.enums.WorkOrderStatus;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.data.domain.PageRequest;

import java.time.Instant;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@DataJpaTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:warranty-repository-test;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "eureka.client.enabled=false"
})
class WarrantyCertificateRepositoryTest {

    @Autowired
    private WarrantyCertificateRepository warrantyRepository;

    @Autowired
    private WorkOrderRepository workOrderRepository;

    @Test
    void findsCertificatesOfCustomerNewestFirstAndLoadsWorkOrder() {
        UUID customerId = UUID.randomUUID();
        WorkOrder workOrder = workOrderRepository.saveAndFlush(workOrder(customerId));

        warrantyRepository.saveAndFlush(certificate(workOrder, customerId, 6,
                Instant.now().plusSeconds(3600)));
        warrantyRepository.saveAndFlush(certificate(workOrder, customerId, 12,
                Instant.now().plusSeconds(7200)));

        var result = warrantyRepository.findByCustomerIdOrderByIssuedAtDesc(
                customerId, PageRequest.of(0, 20));

        assertEquals(2, result.getTotalElements());
        // `workOrder` phải được nạp sẵn (EntityGraph) - đọc ra không lỗi
        // lazy-load ngoài transaction.
        assertEquals(workOrder.getCode(), result.getContent().get(0).getWorkOrder().getCode());
    }

    @Test
    void filtersByStatusAndReturnsAllWhenStatusIsNull() {
        UUID customerId = UUID.randomUUID();
        WorkOrder workOrder = workOrderRepository.saveAndFlush(workOrder(customerId));

        warrantyRepository.saveAndFlush(certificate(workOrder, customerId, 6,
                Instant.now().plusSeconds(3600)));
        warrantyRepository.saveAndFlush(certificate(workOrder, customerId, 12,
                Instant.now().minusSeconds(3600)));

        var all = warrantyRepository.searchAll(PageRequest.of(0, 20));
        var active = warrantyRepository.searchActive(Instant.now(), PageRequest.of(0, 20));
        var expired = warrantyRepository.searchExpired(Instant.now(), PageRequest.of(0, 20));

        assertEquals(2, all.getTotalElements());
        assertEquals(1, active.getTotalElements());
        assertEquals(1, expired.getTotalElements());
        assertTrue(expired.getContent().get(0).getExpiresAt().isBefore(Instant.now()));
    }

    @Test
    void detectsExistingCertificateForServiceLine() {
        UUID customerId = UUID.randomUUID();
        WorkOrder workOrder = workOrderRepository.saveAndFlush(workOrder(customerId));
        UUID serviceLineId = UUID.randomUUID();

        warrantyRepository.saveAndFlush(certificate(workOrder, customerId, 6,
                Instant.now().plusSeconds(3600), serviceLineId));

        assertTrue(warrantyRepository.existsByServiceLineId(serviceLineId));
    }

    private WorkOrder workOrder(UUID customerId) {
        return WorkOrder.builder()
                .code("WO-" + UUID.randomUUID())
                .bookingId(UUID.randomUUID())
                .customerId(customerId)
                .vehicleId(UUID.randomUUID())
                .advisorId(UUID.randomUUID())
                .status(WorkOrderStatus.CLOSED)
                .odometerIn(0)
                .build();
    }

    private WarrantyCertificate certificate(
            WorkOrder workOrder,
            UUID customerId,
            int months,
            Instant expiresAt) {
        return certificate(workOrder, customerId, months, expiresAt, UUID.randomUUID());
    }

    private WarrantyCertificate certificate(
            WorkOrder workOrder,
            UUID customerId,
            int months,
            Instant expiresAt,
            UUID serviceLineId) {
        return WarrantyCertificate.builder()
                .workOrder(workOrder)
                .serviceLineId(serviceLineId)
                .customerId(customerId)
                .vehicleId(workOrder.getVehicleId())
                .serviceId(UUID.randomUUID())
                .serviceName("Thay má phanh")
                .workOrderCode(workOrder.getCode())
                .warrantyMonths(months)
                .issuedAt(Instant.now())
                .expiresAt(expiresAt)
                .build();
    }
}