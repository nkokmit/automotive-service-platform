package com.example.work_order_service.repository;

import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.entity.WorkOrderFeedback;
import com.example.work_order_service.entity.WorkOrderServiceFeedback;
import com.example.work_order_service.enums.WorkOrderStatus;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

@DataJpaTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:work-order-repository-test;DB_CLOSE_DELAY=-1",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.flyway.enabled=false",
        "eureka.client.enabled=false"
})
class WorkOrderRepositoryTest {

    @Autowired
    private WorkOrderRepository workOrderRepository;

    @Autowired
    private WorkOrderFeedbackRepository feedbackRepository;

    @Autowired
    private WorkOrderServiceLineRepository serviceLineRepository;

    @Autowired
    private WorkOrderServiceFeedbackRepository serviceFeedbackRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void filtersByAssignedTechnicianWithoutDuplicateWorkOrders() {
        UUID technicianId = UUID.randomUUID();
        WorkOrder assigned = workOrderRepository.saveAndFlush(workOrder());
        workOrderRepository.saveAndFlush(workOrder());

        UUID estimateId = UUID.randomUUID();
        jdbcTemplate.update("""
                        INSERT INTO estimates
                            (id, code, work_order_id, type, status, total_labor_amount,
                             total_parts_amount, total_amount, created_by, created_at, updated_at)
                        VALUES (?, ?, ?, 'INITIAL', 'DRAFT', 0, 0, 0, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                        """,
                estimateId.toString(), "EST-" + estimateId, assigned.getId().toString(),
                UUID.randomUUID().toString());
        jdbcTemplate.update("""
                INSERT INTO work_order_services
                    (id, estimate_id, service_id, snapshot_name, duration_minutes, required_techs,
                     unit_price, total_price, warranty_months, status, assigned_tech_id, created_at, updated_at)
                VALUES (?, ?, ?, 'Service', 30, 1, 0, 0, 0, 'PENDING', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
                       (?, ?, ?, 'Service', 30, 1, 0, 0, 0, 'PENDING', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                """,
                UUID.randomUUID().toString(), estimateId.toString(), UUID.randomUUID().toString(),
                technicianId.toString(),
                UUID.randomUUID().toString(), estimateId.toString(), UUID.randomUUID().toString(),
                technicianId.toString());

        Page<WorkOrder> result = workOrderRepository.search(
                null, null, null, null, technicianId.toString(), null, null, PageRequest.of(0, 20));

        assertEquals(1, result.getTotalElements());
        assertEquals(assigned.getId(), result.getContent().get(0).getId());
    }

    @Test
    void feedbackEligibilityRequiresClosedWorkOrderWithoutExistingFeedback() {
        UUID customerId = UUID.randomUUID();
        WorkOrder eligible = workOrder(customerId, WorkOrderStatus.CLOSED);
        WorkOrder reviewed = workOrder(customerId, WorkOrderStatus.CLOSED);
        WorkOrder stillUnpaid = workOrder(customerId, WorkOrderStatus.PENDING_PAYMENT);
        workOrderRepository.saveAllAndFlush(List.of(eligible, reviewed, stillUnpaid));
        feedbackRepository.saveAndFlush(WorkOrderFeedback.builder()
                .workOrder(reviewed)
                .customerId(customerId)
                .rating(5)
                .build());

        Page<WorkOrder> result = workOrderRepository.findFeedbackEligible(
                customerId, WorkOrderStatus.CLOSED, PageRequest.of(0, 20));

        assertEquals(List.of(eligible.getId()), result.getContent().stream().map(WorkOrder::getId).toList());
    }

    @Test
    void homepageAggregateAndServiceLinesUseStoredCompletedSnapshots() {
        WorkOrder workOrder = workOrder(UUID.randomUUID(), WorkOrderStatus.CLOSED);
        workOrderRepository.saveAndFlush(workOrder);
        feedbackRepository.saveAndFlush(WorkOrderFeedback.builder()
                .workOrder(workOrder)
                .customerId(workOrder.getCustomerId())
                .rating(5)
                .comment("Great")
                .build());

        UUID estimateId = UUID.randomUUID();
        jdbcTemplate.update("""
                        INSERT INTO estimates
                            (id, code, work_order_id, type, status, total_labor_amount,
                             total_parts_amount, total_amount, created_by, created_at, updated_at)
                        VALUES (?, ?, ?, 'INITIAL', 'APPROVED', 0, 0, 0, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                        """,
                estimateId.toString(), "EST-" + estimateId, workOrder.getId().toString(),
                UUID.randomUUID().toString());
        insertServiceLine(estimateId, "Completed repair", "COMPLETED");
        insertServiceLine(estimateId, "Rejected add-on", "REJECTED");

        UUID completedServiceId = UUID.fromString(jdbcTemplate.queryForObject(
                "select service_id from work_order_services where estimate_id = ? and status = 'COMPLETED'",
                String.class, estimateId.toString()));
        UUID rejectedServiceId = UUID.fromString(jdbcTemplate.queryForObject(
                "select service_id from work_order_services where estimate_id = ? and status = 'REJECTED'",
                String.class, estimateId.toString()));
        // The same service may occur more than once on a work order; count its feedback once.
        jdbcTemplate.update("""
                INSERT INTO work_order_services
                    (id, estimate_id, service_id, snapshot_name, duration_minutes, required_techs,
                     unit_price, total_price, warranty_months, status, created_at, updated_at)
                VALUES (?, ?, ?, 'Duplicate repair', 30, 1, 0, 0, 0, 'COMPLETED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                """, UUID.randomUUID().toString(), estimateId.toString(), completedServiceId.toString());
        // Thống kê theo dịch vụ chỉ tính điểm khách chấm riêng cho dịch vụ đó -
        // đánh giá tổng của phiếu (5 sao ở trên) không còn bị suy cho mọi dịch vụ.
        WorkOrderFeedback overallFeedback = feedbackRepository.findAll().get(0);
        UUID completedLineId = UUID.fromString(jdbcTemplate.queryForObject(
                "select id from work_order_services where estimate_id = ? and status = 'COMPLETED' order by id limit 1",
                String.class, estimateId.toString()));
        serviceFeedbackRepository.saveAndFlush(WorkOrderServiceFeedback.builder()
                .feedback(overallFeedback)
                .serviceLineId(completedLineId)
                .serviceId(completedServiceId)
                .rating(4)
                .build());

        var serviceSummary = feedbackRepository.summarizeByServiceId(completedServiceId);
        assertEquals(4L, serviceSummary.getRatingSum());
        assertEquals(1L, serviceSummary.getReviewCount());
        assertEquals(1L, feedbackRepository.findByCompletedServiceId(completedServiceId, PageRequest.of(0, 5)).getTotalElements());
        // Khách chưa chấm riêng dịch vụ này -> không có điểm, thay vì bị gán 5 sao chung.
        assertEquals(0L, feedbackRepository.summarizeByServiceId(rejectedServiceId).getReviewCount());
        assertEquals(0L, feedbackRepository.findByCompletedServiceId(UUID.randomUUID(), PageRequest.of(0, 5)).getTotalElements());

        FeedbackAggregateProjection aggregate = feedbackRepository.summarize();
        var recent = feedbackRepository.findAllByOrderByCreatedAtDescIdDesc(PageRequest.of(0, 5));
        var serviceLines = serviceLineRepository.findCompletedSnapshotsByWorkOrderIds(List.of(workOrder.getId()));

        assertEquals(5L, aggregate.getRatingSum());
        assertEquals(1L, aggregate.getReviewCount());
        assertEquals(1, recent.getTotalElements());
        assertEquals(java.util.Set.of("Completed repair", "Duplicate repair"),
                new java.util.HashSet<>(serviceLines.stream().map(CompletedServiceLineProjection::getSnapshotName).toList()));
    }

    private WorkOrder workOrder() {
        return workOrder(UUID.randomUUID(), WorkOrderStatus.CREATED);
    }

    private WorkOrder workOrder(UUID customerId, WorkOrderStatus status) {
        return WorkOrder.builder()
                .code("WO-" + UUID.randomUUID())
                .bookingId(UUID.randomUUID())
                .customerId(customerId)
                .vehicleId(UUID.randomUUID())
                .advisorId(UUID.randomUUID())
                .status(status)
                .odometerIn(0)
                .build();
    }

    private void insertServiceLine(UUID estimateId, String name, String status) {
        jdbcTemplate.update("""
                        INSERT INTO work_order_services
                            (id, estimate_id, service_id, snapshot_name, duration_minutes, required_techs,
                             unit_price, total_price, warranty_months, status, created_at, updated_at)
                        VALUES (?, ?, ?, ?, 30, 1, 0, 0, 0, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                        """,
                UUID.randomUUID().toString(), estimateId.toString(), UUID.randomUUID().toString(), name, status);
    }
}
