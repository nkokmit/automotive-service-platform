package com.example.work_order_service.service;

import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.enums.WorkOrderStatus;
import com.example.work_order_service.exception.ApiException;
import com.example.work_order_service.exception.ErrorCode;
import com.example.work_order_service.messaging.producer.PartsReleaseRequestPublisher;
import com.example.work_order_service.messaging.producer.WorkOrderCanceledEventPublisher;
import com.example.work_order_service.repository.EstimateRepository;
import com.example.work_order_service.repository.WorkOrderPartLineRepository;
import com.example.work_order_service.repository.WorkOrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Kiểm chứng việc xoá phiếu sửa chữa.
 *
 * <p>Quy tắc quan trọng: chỉ xoá được phiếu chưa bắt đầu sửa xe. Phiếu đã
 * sửa phải dùng "Huỷ phiếu" để giữ dấu vết đối soát.
 */
@ExtendWith(MockitoExtension.class)
class WorkOrderDeletionTransactionTest {

    private final UUID workOrderId = UUID.randomUUID();
    private final UUID actorId = UUID.randomUUID();

    @Mock
    private WorkOrderRepository workOrderRepository;
    @Mock
    private EstimateRepository estimateRepository;
    @Mock
    private WorkOrderPartLineRepository partLineRepository;
    @Mock
    private PartsReleaseRequestPublisher releaseRequestPublisher;
    @Mock
    private WorkOrderCanceledEventPublisher canceledEventPublisher;

    private WorkOrderDeletionTransaction transaction;

    @BeforeEach
    void setUp() {
        transaction = new WorkOrderDeletionTransaction(
                workOrderRepository,
                estimateRepository,
                partLineRepository,
                releaseRequestPublisher,
                canceledEventPublisher);
    }

    private WorkOrder workOrderIn(WorkOrderStatus status) {
        return WorkOrder.builder()
                .id(workOrderId)
                .code("WO-20261129-0001")
                .customerId(UUID.randomUUID())
                .vehicleId(UUID.randomUUID())
                .status(status)
                .build();
    }

    @Test
    void deletesWorkOrderThatHasNotStartedRepairYet() {
        WorkOrder workOrder = workOrderIn(WorkOrderStatus.CREATED);
        when(workOrderRepository.findByIdForUpdate(workOrderId)).thenReturn(Optional.of(workOrder));
        when(partLineRepository.findByEstimate_WorkOrder_IdOrderByCreatedAtAsc(workOrderId))
                .thenReturn(List.of());

        transaction.delete(workOrderId, actorId);

        verify(estimateRepository).deleteAllByWorkOrder_Id(workOrderId);
        verify(workOrderRepository).delete(workOrder);
        // Không có phụ tùng giữ chỗ thì không cần yêu cầu trả kho.
        verify(releaseRequestPublisher, never()).publish(any());
    }

    @Test
    void deletesWorkOrderInPendingApprovalState() {
        WorkOrder workOrder = workOrderIn(WorkOrderStatus.PENDING_APPROVAL);
        when(workOrderRepository.findByIdForUpdate(workOrderId)).thenReturn(Optional.of(workOrder));
        when(partLineRepository.findByEstimate_WorkOrder_IdOrderByCreatedAtAsc(workOrderId))
                .thenReturn(List.of());

        transaction.delete(workOrderId, actorId);

        verify(workOrderRepository).delete(workOrder);
    }

    @Test
    void rejectsDeletingWorkOrderThatAlreadyUnderwentRepair() {
        WorkOrder workOrder = workOrderIn(WorkOrderStatus.IN_PROGRESS);
        when(workOrderRepository.findByIdForUpdate(workOrderId)).thenReturn(Optional.of(workOrder));

        ApiException exception = assertThrows(ApiException.class,
                () -> transaction.delete(workOrderId, actorId));

        assertEquals(ErrorCode.WORK_ORDER_NOT_DELETABLE, exception.getErrorCode());
        verify(workOrderRepository, never()).delete(any());
        verify(estimateRepository, never()).deleteAllByWorkOrder_Id(any());
    }

    @Test
    void rejectsDeletingCompletedOrPaidWorkOrder() {
        WorkOrder workOrder = workOrderIn(WorkOrderStatus.PENDING_PAYMENT);
        when(workOrderRepository.findByIdForUpdate(workOrderId)).thenReturn(Optional.of(workOrder));

        ApiException exception = assertThrows(ApiException.class,
                () -> transaction.delete(workOrderId, actorId));

        assertEquals(ErrorCode.WORK_ORDER_NOT_DELETABLE, exception.getErrorCode());
        verify(workOrderRepository, never()).delete(any());
    }
}
