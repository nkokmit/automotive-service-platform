package com.example.work_order_service.service;

import com.example.work_order_service.entity.Estimate;
import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.entity.WorkOrderPartLine;
import com.example.work_order_service.entity.WorkOrderServiceLine;
import com.example.work_order_service.enums.EstimateStatus;
import com.example.work_order_service.enums.WorkOrderPartStatus;
import com.example.work_order_service.enums.WorkOrderServiceStatus;
import com.example.work_order_service.enums.WorkOrderStatus;
import com.example.work_order_service.exception.ApiException;
import com.example.work_order_service.exception.ErrorCode;
import com.example.work_order_service.messaging.event.WorkOrderCompletedEvent;
import com.example.work_order_service.messaging.producer.WorkOrderCompletedEventPublisher;
import com.example.work_order_service.repository.WorkOrderPartLineRepository;
import com.example.work_order_service.repository.WorkOrderRepository;
import com.example.work_order_service.repository.WorkOrderServiceLineRepository;
import com.example.work_order_service.repository.WorkOrderServiceLineTechnicianRepository;
import com.example.work_order_service.repository.WorkOrderStatusHistoryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Kiểm chứng luồng "tư vấn viên hoàn thành hộ kỹ thuật viên".
 *
 * <p>Đây là yêu cầu nghiệp vụ: khi kỹ thuật viên đã thực hiện xong nhưng
 * chưa cập nhật hệ thống, tư vấn viên cần đóng được phiếu mà không bị chặn
 * bởi trạng thái "chưa hoàn thành" của các hạng mục.
 */
@ExtendWith(MockitoExtension.class)
class WorkOrderForceCompletionTest {

    private final UUID workOrderId = UUID.randomUUID();
    private final UUID actorId = UUID.randomUUID();
    private final UUID customerId = UUID.randomUUID();
    private final UUID vehicleId = UUID.randomUUID();

    @Mock
    private WorkOrderRepository workOrderRepository;
    @Mock
    private WorkOrderServiceLineRepository serviceLineRepository;
    @Mock
    private WorkOrderPartLineRepository partLineRepository;
    @Mock
    private WorkOrderStatusHistoryRepository historyRepository;
    @Mock
    private WorkOrderPartTransaction partTransaction;
    @Mock
    private WorkOrderCompletedEventPublisher eventPublisher;
    @Mock
    private WorkOrderServiceLineTechnicianRepository technicianRepository;
    @Mock
    private WarrantyCertificateService warrantyCertificateService;

    private WorkOrder workOrder;
    private WorkOrderCompletionTransaction transaction;

    @BeforeEach
    void setUp() {
        transaction = new WorkOrderCompletionTransaction(
                workOrderRepository,
                serviceLineRepository,
                partLineRepository,
                historyRepository,
                partTransaction,
                eventPublisher,
                technicianRepository,
                warrantyCertificateService);
        workOrder = WorkOrder.builder()
                .id(workOrderId)
                .code("WO-20261129-0001")
                .customerId(customerId)
                .vehicleId(vehicleId)
                .status(WorkOrderStatus.IN_PROGRESS)
                .build();
        when(workOrderRepository.findByIdForUpdate(workOrderId)).thenReturn(Optional.of(workOrder));
    }

    @Test
    void forceCompleteClosesOutstandingServiceLinesAndPartLines() {
        // Hạng mục thợ đã bắt đầu làm nhưng chưa bấm "Hoàn thành".
        WorkOrderServiceLine inProgressService = WorkOrderServiceLine.builder()
                .id(UUID.randomUUID())
                .serviceId(UUID.randomUUID())
                .snapshotName("Thay phu")
                .unitPrice(BigDecimal.valueOf(100))
                .totalPrice(BigDecimal.valueOf(100))
                .status(WorkOrderServiceStatus.IN_PROGRESS)
                .build();
        // Hạng mục khách chưa duyệt → không tính tiền.
        WorkOrderServiceLine pendingService = WorkOrderServiceLine.builder()
                .id(UUID.randomUUID())
                .serviceId(UUID.randomUUID())
                .snapshotName("Nâng cấp")
                .unitPrice(BigDecimal.valueOf(500))
                .totalPrice(BigDecimal.valueOf(500))
                .status(WorkOrderServiceStatus.PENDING)
                .build();
        // Phụ tùng được duyệt nhưng chưa giữ kho → đóng nốt.
        WorkOrderPartLine approvedPart = WorkOrderPartLine.builder()
                .id(UUID.randomUUID())
                .partId(UUID.randomUUID())
                .snapshotName("Lọc gió")
                .snapshotSku("FLT-1")
                .snapshotUnit("EA")
                .reservedQuantity(0)
                .issuedQuantity(0)
                .releasedQuantity(0)
                .unitPrice(BigDecimal.valueOf(30))
                .totalPrice(BigDecimal.valueOf(30))
                .status(WorkOrderPartStatus.APPROVED)
                .estimate(Estimate.builder().status(EstimateStatus.APPROVED).build())
                .build();

        when(serviceLineRepository.findByEstimate_WorkOrder_IdOrderByCreatedAtAsc(workOrderId))
                .thenReturn(List.of(inProgressService, pendingService));
        when(partLineRepository.findByEstimate_WorkOrder_IdOrderByCreatedAtAsc(workOrderId))
                .thenReturn(List.of(approvedPart));

        transaction.completeForce(workOrderId, actorId);

        // Hạng mục thợ đang làm → COMPLETED.
        assertEquals(WorkOrderServiceStatus.COMPLETED, inProgressService.getStatus());
        assertNotNull(inProgressService.getCompletedAt());
        // Hạng mục khách chưa duyệt → REJECTED (không tính tiền).
        assertEquals(WorkOrderServiceStatus.REJECTED, pendingService.getStatus());
        // Phụ tùng chưa giữ kho → REJECTED.
        assertEquals(WorkOrderPartStatus.REJECTED, approvedPart.getStatus());

        assertEquals(WorkOrderStatus.PENDING_PAYMENT, workOrder.getStatus());
        verify(partTransaction).releaseOutstandingParts(workOrderId, actorId);
    }

    @Test
    void forceCompletePublishesOnlyCompletedServicesToBilling() {
        WorkOrderServiceLine completedService = WorkOrderServiceLine.builder()
                .id(UUID.randomUUID())
                .serviceId(UUID.randomUUID())
                .snapshotName("Thay phu")
                .unitPrice(BigDecimal.valueOf(100))
                .totalPrice(BigDecimal.valueOf(100))
                .status(WorkOrderServiceStatus.COMPLETED)
                .build();
        WorkOrderServiceLine pendingService = WorkOrderServiceLine.builder()
                .id(UUID.randomUUID())
                .serviceId(UUID.randomUUID())
                .snapshotName("Nâng cấp")
                .unitPrice(BigDecimal.valueOf(500))
                .totalPrice(BigDecimal.valueOf(500))
                .status(WorkOrderServiceStatus.PENDING)
                .build();

        when(serviceLineRepository.findByEstimate_WorkOrder_IdOrderByCreatedAtAsc(workOrderId))
                .thenReturn(List.of(completedService, pendingService));
        when(partLineRepository.findByEstimate_WorkOrder_IdOrderByCreatedAtAsc(workOrderId))
                .thenReturn(List.of());

        transaction.completeForce(workOrderId, actorId);

        ArgumentCaptor<WorkOrderCompletedEvent> eventCaptor =
                ArgumentCaptor.forClass(WorkOrderCompletedEvent.class);
        verify(eventPublisher).publish(eventCaptor.capture());

        WorkOrderCompletedEvent event = eventCaptor.getValue();
        // Chỉ dòng COMPLETED mới được tính tiền.
        assertEquals(1, event.services().size());
        assertEquals("Thay phu", event.services().get(0).name());
        assertEquals(BigDecimal.valueOf(100), event.totalAmount());
    }

    @Test
    void forceCompleteStillRejectsWorkOrderOutsideInProgress() {
        workOrder.setStatus(WorkOrderStatus.PENDING_PAYMENT);

        ApiException exception = assertThrows(ApiException.class,
                () -> transaction.completeForce(workOrderId, actorId));

        assertEquals(ErrorCode.INVALID_WORK_ORDER_STATUS_TRANSITION, exception.getErrorCode());
        verify(serviceLineRepository, never()).findByEstimate_WorkOrder_IdOrderByCreatedAtAsc(any());
        verify(eventPublisher, never()).publish(any());
    }

    @Test
    void normalCompleteStillRejectsOutstandingServiceLines() {
        WorkOrderServiceLine inProgressService = WorkOrderServiceLine.builder()
                .id(UUID.randomUUID())
                .status(WorkOrderServiceStatus.IN_PROGRESS)
                .build();

        when(serviceLineRepository.findByEstimate_WorkOrder_IdOrderByCreatedAtAsc(workOrderId))
                .thenReturn(List.of(inProgressService));

        ApiException exception = assertThrows(ApiException.class,
                () -> transaction.complete(workOrderId, actorId));

        assertEquals(ErrorCode.INVALID_WORK_ORDER_STATUS_TRANSITION, exception.getErrorCode());
        // Dòng chưa xong phải giữ nguyên trạng thái.
        assertEquals(WorkOrderServiceStatus.IN_PROGRESS, inProgressService.getStatus());
        verify(serviceLineRepository, never()).saveAll(anyList());
        verify(eventPublisher, never()).publish(any());
    }
}
