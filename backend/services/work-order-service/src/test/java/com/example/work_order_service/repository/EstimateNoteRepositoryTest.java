package com.example.work_order_service.repository;

import com.example.work_order_service.entity.Estimate;
import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.enums.EstimateType;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

@DataJpaTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:estimate-note-test;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "eureka.client.enabled=false"
})
class EstimateNoteRepositoryTest {

    @Autowired
    private WorkOrderRepository workOrderRepository;
    @Autowired
    private EstimateRepository estimateRepository;
    @Autowired
    private EntityManager entityManager;

    @Test
    void persistsMultilineVietnameseNotesAndAllowsClearing() {
        WorkOrder workOrder = workOrderRepository.saveAndFlush(WorkOrder.builder()
                .code("WO-" + UUID.randomUUID())
                .bookingId(UUID.randomUUID())
                .customerId(UUID.randomUUID())
                .vehicleId(UUID.randomUUID())
                .advisorId(UUID.randomUUID())
                .odometerIn(10000)
                .build());
        String note = "Má phanh đã mòn, cần thay để đảm bảo an toàn.\n" + "Đề xuất thay dầu. ".repeat(250);
        Estimate estimate = estimateRepository.saveAndFlush(Estimate.builder()
                .code("EST-" + UUID.randomUUID())
                .workOrder(workOrder)
                .type(EstimateType.INITIAL)
                .createdBy(UUID.randomUUID())
                .note(note)
                .build());
        UUID estimateId = estimate.getId();
        entityManager.clear();

        Estimate reloaded = estimateRepository.findById(estimateId).orElseThrow();
        assertEquals(note, reloaded.getNote());
        reloaded.setNote(null);
        estimateRepository.saveAndFlush(reloaded);
        entityManager.clear();

        assertNull(estimateRepository.findById(estimateId).orElseThrow().getNote());
    }
}