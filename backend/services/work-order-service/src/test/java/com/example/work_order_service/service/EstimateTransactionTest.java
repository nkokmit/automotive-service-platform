package com.example.work_order_service.service;

import com.example.work_order_service.dto.request.AddServiceToEstimateRequest;
import com.example.work_order_service.dto.request.AddPartToEstimateRequest;
import com.example.work_order_service.dto.request.CreateEstimateRequest;
import com.example.work_order_service.dto.request.EstimateDecisionRequest;
import com.example.work_order_service.dto.request.EstimateItemDecisionRequest;
import com.example.work_order_service.entity.Estimate;
import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.entity.WorkOrderPartLine;
import com.example.work_order_service.entity.WorkOrderServiceLine;
import com.example.work_order_service.enums.EstimateStatus;
import com.example.work_order_service.enums.EstimateItemDecision;
import com.example.work_order_service.enums.EstimateItemType;
import com.example.work_order_service.enums.EstimateType;
import com.example.work_order_service.enums.WorkOrderPartStatus;
import com.example.work_order_service.enums.WorkOrderServiceStatus;
import com.example.work_order_service.enums.WorkOrderStatus;
import com.example.work_order_service.exception.ApiException;
import com.example.work_order_service.exception.ErrorCode;
import com.example.work_order_service.integration.ServiceEstimateCatalog;
import com.example.work_order_service.integration.contract.InternalServiceBomContract;
import com.example.work_order_service.integration.contract.InternalServiceCatalogContract;
import com.example.work_order_service.integration.contract.InternalPartCatalogContract;
import com.example.work_order_service.mapper.EstimateMapper;
import com.example.work_order_service.messaging.event.EstimateApprovedEvent;
import com.example.work_order_service.messaging.event.EstimatePendingApprovalEvent;
import com.example.work_order_service.messaging.event.PartsReleaseRequestedEvent;
import com.example.work_order_service.messaging.event.PartsReservationRequestedEvent;
import com.example.work_order_service.messaging.producer.EstimateEventPublisher;
import com.example.work_order_service.messaging.producer.PartsReleaseRequestPublisher;
import com.example.work_order_service.messaging.producer.PartsReservationRequestPublisher;
import com.example.work_order_service.messaging.producer.WorkOrderCanceledEventPublisher;
import com.example.work_order_service.repository.EstimateRepository;
import com.example.work_order_service.repository.WorkOrderPartLineRepository;
import com.example.work_order_service.repository.WorkOrderRepository;
import com.example.work_order_service.repository.WorkOrderServiceLineRepository;
import com.example.work_order_service.repository.WorkOrderServiceLineTechnicianRepository;
import com.example.work_order_service.repository.WorkOrderStatusHistoryRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class EstimateTransactionTest {

    private static final UUID ESTIMATE_ID = UUID.randomUUID();

    @Mock
    private WorkOrderRepository workOrderRepository;
    @Mock
    private EstimateRepository estimateRepository;
    @Mock
    private WorkOrderServiceLineRepository serviceLineRepository;
    @Mock
    private WorkOrderPartLineRepository partLineRepository;
    @Mock
    private WorkOrderServiceLineTechnicianRepository technicianRepository;
    @Mock
    private WorkOrderStatusHistoryRepository statusHistoryRepository;
    @Mock
    private PartsReservationRequestPublisher reservationRequestPublisher;
    @Mock
    private PartsReleaseRequestPublisher releaseRequestPublisher;
    @Mock
    private WorkOrderCanceledEventPublisher canceledEventPublisher;
    @Mock
    private EstimateEventPublisher estimateEventPublisher;
    @Mock
    private WorkOrderPartTransaction workOrderPartTransaction;
    @Mock
    private DocumentCodeGenerator codeGenerator;

    private EstimateTransaction transaction;
    private Estimate estimate;
    private List<WorkOrderServiceLine> serviceLines;
    private List<WorkOrderPartLine> partLines;

    @BeforeEach
    void setUp() {
        transaction = new EstimateTransaction(
                workOrderRepository,
                statusHistoryRepository,
                workOrderPartTransaction,
                estimateRepository,
                serviceLineRepository,
                partLineRepository,
                new EstimateMapper(technicianRepository),
                reservationRequestPublisher,
                releaseRequestPublisher,
                canceledEventPublisher,
                estimateEventPublisher,
                codeGenerator);
        lenient().when(codeGenerator.nextEstimateCode()).thenReturn("EST-20261129-0001");
        UUID workOrderId = UUID.randomUUID();
        estimate = Estimate.builder()
                .id(ESTIMATE_ID)
                .code("EST-" + ESTIMATE_ID)
                .workOrder(WorkOrder.builder()
                        .id(workOrderId)
                        .code("WO-" + workOrderId)
                        .customerId(UUID.randomUUID())
                        .vehicleId(UUID.randomUUID())
                        .advisorId(UUID.randomUUID())
                        .build())
                .type(EstimateType.INITIAL)
                .status(EstimateStatus.DRAFT)
                .totalLaborAmount(BigDecimal.ZERO)
                .totalPartsAmount(BigDecimal.ZERO)
                .totalAmount(BigDecimal.ZERO)
                .build();
        lenient().when(workOrderRepository.findByIdForUpdate(estimate.getWorkOrder().getId()))
                .thenReturn(Optional.of(estimate.getWorkOrder()));
        serviceLines = new ArrayList<>();
        partLines = new ArrayList<>();
        lenient().when(estimateRepository.findByIdForUpdate(ESTIMATE_ID)).thenReturn(Optional.of(estimate));
        lenient().when(serviceLineRepository.saveAndFlush(any(WorkOrderServiceLine.class))).thenAnswer(invocation -> {
            WorkOrderServiceLine line = invocation.getArgument(0);
            line.setId(UUID.randomUUID());
            serviceLines.add(line);
            return line;
        });
        lenient().when(serviceLineRepository.findByEstimate_IdOrderByCreatedAtAsc(ESTIMATE_ID))
                .thenAnswer(invocation -> List.copyOf(serviceLines));
        lenient().when(partLineRepository.saveAll(any())).thenAnswer(invocation -> {
            List<WorkOrderPartLine> lines = invocation.getArgument(0);
            partLines.addAll(lines);
            return lines;
        });
        lenient().when(partLineRepository.saveAndFlush(any(WorkOrderPartLine.class))).thenAnswer(invocation -> {
            WorkOrderPartLine line = invocation.getArgument(0);
            line.setId(UUID.randomUUID());
            partLines.add(line);
            return line;
        });
        lenient().when(partLineRepository.findByEstimate_IdOrderByCreatedAtAsc(ESTIMATE_ID))
                .thenAnswer(invocation -> List.copyOf(partLines));
        lenient().when(estimateRepository.save(any(Estimate.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));
    }

    @Test
    void createsBothEstimateTypesWithCustomerVisibleNote() {
        String note = "Má phanh đã mòn.\nĐề xuất thay để đảm bảo an toàn.";
        for (EstimateType type : EstimateType.values()) {
            estimate.getWorkOrder().setStatus(type == EstimateType.INITIAL
                    ? WorkOrderStatus.DIAGNOSING : WorkOrderStatus.IN_PROGRESS);
            when(estimateRepository.save(any(Estimate.class))).thenAnswer(invocation -> {
                Estimate saved = invocation.getArgument(0);
                saved.setId(ESTIMATE_ID);
                return saved;
            });

            var result = transaction.create(estimate.getWorkOrder().getId(),
                    new CreateEstimateRequest(type, "  " + note + "  "), UUID.randomUUID());

            assertEquals(note, result.note());
            assertEquals(type, result.type());
        }
    }

    @Test
    void createsEstimateWithoutNoteForExistingClients() {
        estimate.getWorkOrder().setStatus(WorkOrderStatus.DIAGNOSING);
        when(estimateRepository.save(any(Estimate.class))).thenAnswer(invocation -> {
            Estimate saved = invocation.getArgument(0);
            saved.setId(ESTIMATE_ID);
            return saved;
        });

        var result = transaction.create(estimate.getWorkOrder().getId(),
                new CreateEstimateRequest(EstimateType.INITIAL), UUID.randomUUID());

        assertNull(result.note());
    }

    @Test
    void updatesDraftNoteAndReturnsItInEstimateDetails() {
        String note = "Dầu đã đến hạn.\nCần thay dầu động cơ.";

        var result = transaction.updateNote(ESTIMATE_ID, "  " + note + "  ");

        assertEquals(note, estimate.getNote());
        assertEquals(note, result.note());
        verify(estimateRepository).save(estimate);
        when(estimateRepository.findById(ESTIMATE_ID)).thenReturn(Optional.of(estimate));
        assertEquals(note, transaction.get(ESTIMATE_ID).note());
    }

    @Test
    void clearsDraftNoteWithBlankOrNullInput() {
        estimate.setNote("Ghi chú cũ");
        assertNull(transaction.updateNote(ESTIMATE_ID, " \n\t ").note());
        assertNull(estimate.getNote());
        estimate.setNote("Ghi chú mới");
        assertNull(transaction.updateNote(ESTIMATE_ID, null).note());
        assertNull(estimate.getNote());
    }

    @Test
    void refusesNoteChangesAfterDraftWithoutChangingSavedNote() {
        estimate.setNote("Nội dung khách đã nhận");
        for (EstimateStatus status : EstimateStatus.values()) {
            if (status == EstimateStatus.DRAFT) continue;
            estimate.setStatus(status);

            ApiException error = assertThrows(ApiException.class,
                    () -> transaction.updateNote(ESTIMATE_ID, "Nội dung khác"));

            assertEquals(ErrorCode.ESTIMATE_NOT_EDITABLE, error.getErrorCode());
            assertEquals("Nội dung khách đã nhận", estimate.getNote());
        }
        verify(estimateRepository, never()).save(any());
    }

    @Test
    void refusesNoteUpdateForMissingEstimate() {
        UUID missingId = UUID.randomUUID();
        when(estimateRepository.findByIdForUpdate(missingId)).thenReturn(Optional.empty());

        ApiException error = assertThrows(ApiException.class,
                () -> transaction.updateNote(missingId, "Ghi chú"));

        assertEquals(ErrorCode.ESTIMATE_NOT_FOUND, error.getErrorCode());
        verify(estimateRepository, never()).save(any());
    }

    @Test
    void submissionPreservesCustomerVisibleNote() {
        estimate.getWorkOrder().setStatus(WorkOrderStatus.DIAGNOSING);
        transaction.updateNote(ESTIMATE_ID, "Động cơ có cặn bẩn, cần thay dầu.");

        var result = transaction.submit(ESTIMATE_ID, UUID.randomUUID());

        assertEquals(EstimateStatus.PENDING_APPROVAL, result.status());
        assertEquals("Động cơ có cặn bẩn, cần thay dầu.", result.note());
    }

    @Test
    void addsOneServiceAndUsesDefaultBomQuantityAndTotals() {
        UUID serviceId = UUID.randomUUID();
        UUID partId = UUID.randomUUID();
        ServiceEstimateCatalog catalog = new ServiceEstimateCatalog(
                new InternalServiceCatalogContract(serviceId, "Oil change", 30, 1,
                        BigDecimal.valueOf(250), true),
                BigDecimal.valueOf(300),
                List.of(new InternalServiceBomContract(partId, "OIL-1", "Engine oil", "L", 2,
                        BigDecimal.valueOf(40), true)));

        var result = transaction.addService(ESTIMATE_ID, new AddServiceToEstimateRequest(serviceId), catalog);

        assertEquals(EstimateStatus.DRAFT, result.status());
        assertEquals(BigDecimal.valueOf(300), result.totalLaborAmount());
        assertEquals(BigDecimal.valueOf(80), result.totalPartsAmount());
        assertEquals(BigDecimal.valueOf(380), result.totalAmount());
        assertEquals(WorkOrderServiceStatus.PENDING, result.serviceLines().get(0).status());
        assertEquals(partId, result.partLines().get(0).partId());
        assertEquals(2, result.partLines().get(0).requestedQuantity());
        assertEquals("L", result.partLines().get(0).snapshotUnit());
        assertEquals(WorkOrderPartStatus.PENDING, result.partLines().get(0).status());
    }

    @Test
    void customServicePriceOverridesQuoteAndBomExpansionCanBeDisabled() {
        UUID serviceId = UUID.randomUUID();
        UUID partId = UUID.randomUUID();
        ServiceEstimateCatalog catalog = new ServiceEstimateCatalog(
                new InternalServiceCatalogContract(serviceId, "Oil change", 30, 1,
                        BigDecimal.valueOf(250), true),
                BigDecimal.valueOf(300),
                List.of(new InternalServiceBomContract(partId, "OIL-1", "Engine oil", "L", 2,
                        BigDecimal.valueOf(40), true)));

        var result = transaction.addService(
                ESTIMATE_ID,
                new AddServiceToEstimateRequest(serviceId, BigDecimal.valueOf(125), false),
                catalog);

        assertEquals(BigDecimal.valueOf(125), result.totalLaborAmount());
        assertEquals(BigDecimal.ZERO, result.totalPartsAmount());
        assertEquals(0, result.partLines().size());
    }

    @Test
    void createsInitialEstimateOnlyWhileDiagnosing() {
        UUID workOrderId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();
        WorkOrder workOrder = WorkOrder.builder()
                .id(workOrderId)
                .status(WorkOrderStatus.DIAGNOSING)
                .build();
        when(workOrderRepository.findByIdForUpdate(workOrderId)).thenReturn(Optional.of(workOrder));
        when(estimateRepository.save(any())).thenAnswer(invocation -> {
            Estimate saved = invocation.getArgument(0);
            saved.setId(UUID.randomUUID());
            return saved;
        });

        var result = transaction.create(
                workOrderId, new CreateEstimateRequest(EstimateType.INITIAL), actorId);

        assertEquals(EstimateType.INITIAL, result.type());
        assertEquals(EstimateStatus.DRAFT, result.status());
        assertEquals(workOrderId, result.workOrderId());
    }

    @Test
    void createsSupplementaryEstimateOnlyWhileWorkOrderIsInProgress() {
        UUID workOrderId = UUID.randomUUID();
        UUID actorId = UUID.randomUUID();
        WorkOrder workOrder = WorkOrder.builder()
                .id(workOrderId)
                .status(WorkOrderStatus.IN_PROGRESS)
                .build();
        when(workOrderRepository.findByIdForUpdate(workOrderId)).thenReturn(Optional.of(workOrder));
        when(estimateRepository.save(any())).thenAnswer(invocation -> {
            Estimate saved = invocation.getArgument(0);
            saved.setId(UUID.randomUUID());
            return saved;
        });

        var result = transaction.create(
                workOrderId, new CreateEstimateRequest(EstimateType.SUPPLEMENTARY), actorId);

        assertEquals(EstimateType.SUPPLEMENTARY, result.type());
        assertEquals(EstimateStatus.DRAFT, result.status());
        assertEquals(workOrderId, result.workOrderId());
    }

    @Test
    void rejectsSupplementaryEstimateOutsideWorkOrderInProgress() {
        UUID workOrderId = UUID.randomUUID();
        WorkOrder workOrder = WorkOrder.builder()
                .id(workOrderId)
                .status(WorkOrderStatus.DIAGNOSING)
                .build();
        when(workOrderRepository.findByIdForUpdate(workOrderId)).thenReturn(Optional.of(workOrder));

        ApiException exception = assertThrows(ApiException.class,
                () -> transaction.create(
                        workOrderId,
                        new CreateEstimateRequest(EstimateType.SUPPLEMENTARY),
                        UUID.randomUUID()));

        assertEquals(ErrorCode.INVALID_WORK_ORDER_STATUS_TRANSITION, exception.getErrorCode());
        verify(estimateRepository, never()).save(any());
    }

    @Test
    void removesBOMLinesButPreservesManuallyAddedParts() {
        UUID serviceLineId = UUID.randomUUID();
        WorkOrderServiceLine serviceLine = WorkOrderServiceLine.builder()
                .id(serviceLineId)
                .estimate(estimate)
                .totalPrice(BigDecimal.valueOf(100))
                .build();
        serviceLines.add(serviceLine);
        WorkOrderPartLine bomPart = WorkOrderPartLine.builder()
                .estimate(estimate)
                .sourceServiceLineId(serviceLineId)
                .totalPrice(BigDecimal.valueOf(40))
                .build();
        WorkOrderPartLine manualPart = WorkOrderPartLine.builder()
                .estimate(estimate)
                .totalPrice(BigDecimal.valueOf(15))
                .build();
        partLines.addAll(List.of(bomPart, manualPart));
        estimate.setStatus(EstimateStatus.PENDING_APPROVAL);
        when(serviceLineRepository.findByIdAndEstimate_Id(serviceLineId, ESTIMATE_ID))
                .thenReturn(Optional.of(serviceLine));
        doAnswer(invocation -> {
            partLines.removeIf(line -> serviceLineId.equals(line.getSourceServiceLineId()));
            return null;
        }).when(partLineRepository).deleteBySourceServiceLineId(serviceLineId);
        doAnswer(invocation -> {
            serviceLines.remove(serviceLine);
            return null;
        }).when(serviceLineRepository).delete(serviceLine);

        transaction.removeService(ESTIMATE_ID, serviceLineId);

        assertEquals(0, estimate.getTotalLaborAmount().compareTo(BigDecimal.ZERO));
        assertEquals(0, estimate.getTotalPartsAmount().compareTo(BigDecimal.valueOf(15)));
        assertEquals(1, partLines.size());
        assertEquals(manualPart, partLines.get(0));
        verify(partLineRepository).deleteBySourceServiceLineId(serviceLineId);
    }

    @Test
    void rejectsAddingServiceAfterEstimateWasSubmitted() {
        estimate.setStatus(EstimateStatus.PENDING_APPROVAL);

        ApiException exception = assertThrows(ApiException.class,
                () -> transaction.addService(ESTIMATE_ID,
                        new AddServiceToEstimateRequest(UUID.randomUUID()),
                        new ServiceEstimateCatalog(
                                new InternalServiceCatalogContract(UUID.randomUUID(), "Service", 1, 1,
                                        BigDecimal.ZERO, true),
                                List.of())));

        assertEquals(ErrorCode.ESTIMATE_NOT_EDITABLE, exception.getErrorCode());
        verify(serviceLineRepository, never()).saveAndFlush(any());
    }

    @Test
    void addsManualPartWithCatalogSnapshotAndRecalculatesTotals() {
        UUID partId = UUID.randomUUID();
        InternalPartCatalogContract part = new InternalPartCatalogContract(
                partId, "FILTER-1", "Oil filter", "pcs", BigDecimal.valueOf(25), true);

        var result = transaction.addPart(
                ESTIMATE_ID, new AddPartToEstimateRequest(partId, 3), part);

        assertEquals(EstimateStatus.DRAFT, result.status());
        assertEquals(BigDecimal.valueOf(75), result.totalPartsAmount());
        assertEquals(BigDecimal.valueOf(75), result.totalAmount());
        assertEquals(1, result.partLines().size());
        assertEquals(partId, result.partLines().get(0).partId());
        assertEquals("FILTER-1", result.partLines().get(0).snapshotSku());
        assertEquals("Oil filter", result.partLines().get(0).snapshotName());
        assertEquals(3, result.partLines().get(0).requestedQuantity());
        assertEquals(WorkOrderPartStatus.PENDING, result.partLines().get(0).status());
    }

    @Test
    void deletesSupplementaryEstimateAndReleasesReservedParts() {
        UUID actorId = UUID.randomUUID();
        WorkOrder workOrder = estimate.getWorkOrder();
        workOrder.setStatus(WorkOrderStatus.IN_PROGRESS);
        estimate.setType(EstimateType.SUPPLEMENTARY);
        estimate.setStatus(EstimateStatus.DRAFT);

        UUID partLineId = UUID.randomUUID();
        WorkOrderPartLine partLine = WorkOrderPartLine.builder()
                .id(partLineId)
                .estimate(estimate)
                .partId(UUID.randomUUID())
                .status(WorkOrderPartStatus.RESERVED)
                .requestedQuantity(3)
                .reservedQuantity(3)
                .issuedQuantity(0)
                .releasedQuantity(0)
                .totalPrice(BigDecimal.valueOf(75))
                .build();
        partLines.add(partLine);

        transaction.delete(ESTIMATE_ID, actorId);

        // Phụ tùng đang giữ chỗ phải được yêu cầu trả lại kho.
        verify(releaseRequestPublisher).publish(any(PartsReleaseRequestedEvent.class));
        verify(partLineRepository).deleteAllByEstimate_Id(ESTIMATE_ID);
        verify(serviceLineRepository).deleteAllByEstimate_Id(ESTIMATE_ID);
        verify(estimateRepository).delete(estimate);
    }

    @Test
    void deletesSupplementaryEstimateWithoutReservedParts() {
        UUID actorId = UUID.randomUUID();
        WorkOrder workOrder = estimate.getWorkOrder();
        workOrder.setStatus(WorkOrderStatus.IN_PROGRESS);
        estimate.setType(EstimateType.SUPPLEMENTARY);
        estimate.setStatus(EstimateStatus.PENDING_APPROVAL);

        transaction.delete(ESTIMATE_ID, actorId);

        verify(releaseRequestPublisher, never()).publish(any(PartsReleaseRequestedEvent.class));
        verify(estimateRepository).delete(estimate);
    }

    @Test
    void refusesDeletingInitialEstimateThatWasAlreadyUsedForRepair() {
        UUID actorId = UUID.randomUUID();
        WorkOrder workOrder = estimate.getWorkOrder();
        workOrder.setStatus(WorkOrderStatus.IN_PROGRESS);
        estimate.setType(EstimateType.INITIAL);
        estimate.setStatus(EstimateStatus.APPROVED);

        ApiException exception = assertThrows(
                ApiException.class, () -> transaction.delete(ESTIMATE_ID, actorId));

        assertEquals(ErrorCode.ESTIMATE_NOT_EDITABLE, exception.getErrorCode());
        verify(estimateRepository, never()).delete(any());
    }

    @Test
    void removesPartBeforeFinalDecisionAndRecalculatesTotals() {
        UUID partLineId = UUID.randomUUID();
        WorkOrderPartLine partLine = WorkOrderPartLine.builder()
                .id(partLineId)
                .estimate(estimate)
                .totalPrice(BigDecimal.valueOf(25))
                .build();
        partLines.add(partLine);
        estimate.setStatus(EstimateStatus.PENDING_APPROVAL);
        when(partLineRepository.findByIdAndEstimate_Id(partLineId, ESTIMATE_ID))
                .thenReturn(Optional.of(partLine));
        doAnswer(invocation -> {
            partLines.remove(partLine);
            return null;
        }).when(partLineRepository).delete(partLine);

        transaction.removePart(ESTIMATE_ID, partLineId);

        assertEquals(BigDecimal.ZERO, estimate.getTotalPartsAmount());
        assertEquals(BigDecimal.ZERO, estimate.getTotalAmount());
        verify(partLineRepository).delete(partLine);
    }

    @Test
    void submitsInitialEstimateAndMovesDiagnosingWorkOrderToPendingApproval() {
        UUID submitterId = UUID.randomUUID();
        WorkOrder workOrder = estimate.getWorkOrder();
        workOrder.setStatus(WorkOrderStatus.DIAGNOSING);
        when(workOrderRepository.findByIdForUpdate(workOrder.getId())).thenReturn(Optional.of(workOrder));

        var result = transaction.submit(ESTIMATE_ID, submitterId);

        assertEquals(EstimateStatus.PENDING_APPROVAL, result.status());
        assertEquals(WorkOrderStatus.PENDING_APPROVAL, workOrder.getStatus());
        verify(workOrderRepository).saveAndFlush(workOrder);
        verify(statusHistoryRepository).save(any());
        org.mockito.ArgumentCaptor<EstimatePendingApprovalEvent> eventCaptor =
                org.mockito.ArgumentCaptor.forClass(EstimatePendingApprovalEvent.class);
        verify(estimateEventPublisher).publishPendingApproval(eventCaptor.capture());
        assertEquals(ESTIMATE_ID, eventCaptor.getValue().estimateId());
        assertEquals(estimate.getCode(), eventCaptor.getValue().estimateCode());
        assertEquals(workOrder.getId(), eventCaptor.getValue().workOrderId());
        assertEquals(workOrder.getCode(), eventCaptor.getValue().workOrderCode());
        assertEquals(workOrder.getCustomerId(), eventCaptor.getValue().customerId());
        assertEquals(workOrder.getVehicleId(), eventCaptor.getValue().vehicleId());
    }

    @Test
    void submitsSupplementaryEstimateWithoutChangingInProgressWorkOrder() {
        WorkOrder workOrder = estimate.getWorkOrder();
        workOrder.setStatus(WorkOrderStatus.IN_PROGRESS);
        estimate.setType(EstimateType.SUPPLEMENTARY);
        when(workOrderRepository.findByIdForUpdate(workOrder.getId())).thenReturn(Optional.of(workOrder));

        var result = transaction.submit(ESTIMATE_ID, UUID.randomUUID());

        assertEquals(EstimateStatus.PENDING_APPROVAL, result.status());
        assertEquals(WorkOrderStatus.IN_PROGRESS, workOrder.getStatus());
        verify(workOrderRepository, never()).saveAndFlush(any());
        verify(statusHistoryRepository, never()).save(any());
        verify(estimateEventPublisher).publishPendingApproval(any(EstimatePendingApprovalEvent.class));
    }

    @Test
    void rejectsSubmissionWhenEstimateTypeDoesNotMatchWorkOrderState() {
        WorkOrder workOrder = estimate.getWorkOrder();
        workOrder.setStatus(WorkOrderStatus.IN_PROGRESS);
        when(workOrderRepository.findByIdForUpdate(workOrder.getId())).thenReturn(Optional.of(workOrder));

        ApiException exception = assertThrows(ApiException.class,
                () -> transaction.submit(ESTIMATE_ID, UUID.randomUUID()));

        assertEquals(ErrorCode.INVALID_WORK_ORDER_STATUS_TRANSITION, exception.getErrorCode());
        assertEquals(EstimateStatus.DRAFT, estimate.getStatus());
        verify(statusHistoryRepository, never()).save(any());
    }

    @Test
    void appliesServiceAndPartDecisionsAndMarksEstimatePartiallyApproved() {
        UUID serviceLineId = UUID.randomUUID();
        UUID partLineId = UUID.randomUUID();
        WorkOrderServiceLine serviceLine = WorkOrderServiceLine.builder()
                .id(serviceLineId)
                .estimate(estimate)
                .status(WorkOrderServiceStatus.PENDING)
                .build();
        WorkOrderPartLine partLine = WorkOrderPartLine.builder()
                .id(partLineId)
                .estimate(estimate)
                .status(WorkOrderPartStatus.PENDING)
                .build();
        serviceLines.add(serviceLine);
        partLines.add(partLine);
        estimate.getWorkOrder().setStatus(WorkOrderStatus.PENDING_APPROVAL);
        estimate.setStatus(EstimateStatus.PENDING_APPROVAL);

        var result = transaction.decide(ESTIMATE_ID, new EstimateDecisionRequest(List.of(
                new EstimateItemDecisionRequest(
                        EstimateItemType.SERVICE, serviceLineId, EstimateItemDecision.APPROVED),
                new EstimateItemDecisionRequest(
                        EstimateItemType.PART, partLineId, EstimateItemDecision.REJECTED))),
                UUID.randomUUID());

        assertEquals(WorkOrderServiceStatus.APPROVED, serviceLine.getStatus());
        assertEquals(WorkOrderPartStatus.REJECTED, partLine.getStatus());
        assertEquals(EstimateStatus.PARTIALLY_APPROVED, result.status());
        assertEquals(WorkOrderStatus.IN_PROGRESS, estimate.getWorkOrder().getStatus());
        verify(reservationRequestPublisher, never()).publish(any(PartsReservationRequestedEvent.class));
        org.mockito.ArgumentCaptor<EstimateApprovedEvent> eventCaptor =
                org.mockito.ArgumentCaptor.forClass(EstimateApprovedEvent.class);
        verify(estimateEventPublisher).publishApproved(eventCaptor.capture());
        assertEquals(EstimateStatus.PARTIALLY_APPROVED, eventCaptor.getValue().status());
        assertEquals(estimate.getWorkOrder().getAdvisorId(), eventCaptor.getValue().advisorId());
    }

    @Test
    void publishesApprovedPartsOnlyAfterEstimateDecisionIsFinal() {
        UUID actorId = UUID.randomUUID();
        UUID partId = UUID.randomUUID();
        UUID partLineId = UUID.randomUUID();
        WorkOrderPartLine partLine = WorkOrderPartLine.builder()
                .id(partLineId)
                .estimate(estimate)
                .partId(partId)
                .requestedQuantity(2)
                .status(WorkOrderPartStatus.PENDING)
                .build();
        partLines.add(partLine);
        estimate.getWorkOrder().setStatus(WorkOrderStatus.PENDING_APPROVAL);
        estimate.setStatus(EstimateStatus.PENDING_APPROVAL);

        transaction.decide(ESTIMATE_ID, new EstimateDecisionRequest(List.of(
                new EstimateItemDecisionRequest(
                        EstimateItemType.PART, partLineId, EstimateItemDecision.APPROVED))), actorId);

        org.mockito.ArgumentCaptor<PartsReservationRequestedEvent> eventCaptor =
                org.mockito.ArgumentCaptor.forClass(PartsReservationRequestedEvent.class);
        verify(reservationRequestPublisher).publish(eventCaptor.capture());
        PartsReservationRequestedEvent event = eventCaptor.getValue();
        assertEquals(estimate.getWorkOrder().getId(), event.workOrderId());
        assertEquals(ESTIMATE_ID, event.estimateId());
        assertEquals(actorId, event.requestedBy());
        assertEquals(1, event.parts().size());
        assertEquals(partLineId, event.parts().get(0).workOrderPartId());
        assertEquals(partId, event.parts().get(0).catalogPartId());
        assertEquals(2, event.parts().get(0).quantity());
        assertEquals(WorkOrderStatus.PENDING_APPROVAL, estimate.getWorkOrder().getStatus());
    }

    @Test
    void movesInitialWorkOrderToInProgressWhenApprovedEstimateHasNoParts() {
        UUID actorId = UUID.randomUUID();
        UUID serviceLineId = UUID.randomUUID();
        serviceLines.add(WorkOrderServiceLine.builder()
                .id(serviceLineId)
                .estimate(estimate)
                .status(WorkOrderServiceStatus.PENDING)
                .build());
        estimate.getWorkOrder().setStatus(WorkOrderStatus.PENDING_APPROVAL);
        estimate.setStatus(EstimateStatus.PENDING_APPROVAL);

        transaction.decide(ESTIMATE_ID, new EstimateDecisionRequest(List.of(
                new EstimateItemDecisionRequest(
                        EstimateItemType.SERVICE, serviceLineId, EstimateItemDecision.APPROVED))), actorId);

        assertEquals(WorkOrderStatus.IN_PROGRESS, estimate.getWorkOrder().getStatus());
        verify(workOrderRepository).saveAndFlush(estimate.getWorkOrder());
        verify(statusHistoryRepository).save(any());
        verify(reservationRequestPublisher, never()).publish(any(PartsReservationRequestedEvent.class));
    }

    @Test
    void leavesEstimatePendingUntilEveryLineHasADecision() {
        UUID firstLineId = UUID.randomUUID();
        UUID secondLineId = UUID.randomUUID();
        WorkOrderServiceLine firstLine = WorkOrderServiceLine.builder()
                .id(firstLineId)
                .estimate(estimate)
                .status(WorkOrderServiceStatus.PENDING)
                .build();
        WorkOrderServiceLine secondLine = WorkOrderServiceLine.builder()
                .id(secondLineId)
                .estimate(estimate)
                .status(WorkOrderServiceStatus.PENDING)
                .build();
        serviceLines.addAll(List.of(firstLine, secondLine));
        estimate.getWorkOrder().setStatus(WorkOrderStatus.PENDING_APPROVAL);
        estimate.setStatus(EstimateStatus.PENDING_APPROVAL);
        EstimateDecisionRequest approveFirst = new EstimateDecisionRequest(List.of(
                new EstimateItemDecisionRequest(
                        EstimateItemType.SERVICE, firstLineId, EstimateItemDecision.APPROVED)));

        var pendingResult = transaction.decide(ESTIMATE_ID, approveFirst, UUID.randomUUID());

        assertEquals(EstimateStatus.PENDING_APPROVAL, pendingResult.status());
        assertEquals(WorkOrderServiceStatus.PENDING, secondLine.getStatus());
        verify(estimateEventPublisher, never()).publishApproved(any(EstimateApprovedEvent.class));

        var finalResult = transaction.decide(ESTIMATE_ID, new EstimateDecisionRequest(List.of(
                new EstimateItemDecisionRequest(
                        EstimateItemType.SERVICE, secondLineId, EstimateItemDecision.APPROVED))),
                UUID.randomUUID());

        assertEquals(EstimateStatus.APPROVED, finalResult.status());
        verify(estimateEventPublisher, times(1)).publishApproved(any(EstimateApprovedEvent.class));
    }

    @Test
    void cancelsWorkOrderWhenCustomerRejectsEveryItemOnInitialEstimate() {
        UUID serviceLineId = UUID.randomUUID();
        WorkOrder workOrder = estimate.getWorkOrder();
        workOrder.setStatus(WorkOrderStatus.PENDING_APPROVAL);
        WorkOrderServiceLine serviceLine = WorkOrderServiceLine.builder()
                .id(serviceLineId)
                .estimate(estimate)
                .status(WorkOrderServiceStatus.PENDING)
                .build();
        serviceLines.add(serviceLine);
        estimate.setStatus(EstimateStatus.PENDING_APPROVAL);
        when(workOrderRepository.findByIdForUpdate(workOrder.getId())).thenReturn(Optional.of(workOrder));

        var result = transaction.decide(ESTIMATE_ID, new EstimateDecisionRequest(List.of(
                new EstimateItemDecisionRequest(
                        EstimateItemType.SERVICE, serviceLineId, EstimateItemDecision.REJECTED))),
                UUID.randomUUID());

        assertEquals(EstimateStatus.REJECTED, result.status());
        assertEquals(WorkOrderStatus.CANCELED, workOrder.getStatus());
        verify(statusHistoryRepository).save(any());
        verify(canceledEventPublisher).publish(any());
    }

    @Test
    void doesNotAllowChangingAnExistingItemDecision() {
        UUID serviceLineId = UUID.randomUUID();
        serviceLines.add(WorkOrderServiceLine.builder()
                .id(serviceLineId)
                .estimate(estimate)
                .status(WorkOrderServiceStatus.APPROVED)
                .build());
        estimate.setStatus(EstimateStatus.PENDING_APPROVAL);

        ApiException exception = assertThrows(ApiException.class, () -> transaction.decide(
                ESTIMATE_ID,
                new EstimateDecisionRequest(List.of(new EstimateItemDecisionRequest(
                        EstimateItemType.SERVICE, serviceLineId, EstimateItemDecision.REJECTED))),
                UUID.randomUUID()));

        assertEquals(ErrorCode.ESTIMATE_ITEM_DECISION_CONFLICT, exception.getErrorCode());
    }
}
