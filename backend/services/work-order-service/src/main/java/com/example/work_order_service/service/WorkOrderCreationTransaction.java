package com.example.work_order_service.service;

import com.example.work_order_service.dto.request.CreateWorkOrderRequest;
import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.entity.WorkOrderStatusHistory;
import com.example.work_order_service.enums.WorkOrderStatus;
import com.example.work_order_service.integration.contract.BookingContract;
import com.example.work_order_service.repository.WorkOrderRepository;
import com.example.work_order_service.repository.WorkOrderStatusHistoryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
@RequiredArgsConstructor
public class WorkOrderCreationTransaction {

    private final WorkOrderRepository workOrderRepository;
    private final WorkOrderStatusHistoryRepository historyRepository;
    private final DocumentCodeGenerator codeGenerator;

    @Transactional
    public WorkOrder create(
            CreateWorkOrderRequest request,
            BookingContract booking,
            UUID advisorId
    ) {
        String effectiveCondition = (request.vehicleCondition() != null && !request.vehicleCondition().isBlank())
                ? request.vehicleCondition()
                : booking.symptomSummary();
        String effectiveNote = (request.customerNote() != null && !request.customerNote().isBlank())
                ? request.customerNote()
                : booking.customerNote();
        return create(
                booking.id(),
                booking.customerId(),
                booking.vehicleId(),
                booking.vehicleBrandSnapshot(),
                booking.vehicleModelSnapshot(),
                advisorId,
                request.odometerIn(),
                effectiveCondition,
                effectiveNote,
                booking.damageImageUrl());
    }

    @Transactional
    public WorkOrder createFromCheckInEvent(
            UUID bookingId,
            UUID customerId,
            UUID vehicleId,
            UUID advisorId,
            Integer odometerIn,
            String vehicleCondition,
            String customerNote
    ) {
        return create(bookingId, customerId, vehicleId, null, null, advisorId, odometerIn, vehicleCondition, customerNote, null);
    }

    private WorkOrder create(
            UUID bookingId,
            UUID customerId,
            UUID vehicleId,
            String vehicleBrandSnapshot,
            String vehicleModelSnapshot,
            UUID advisorId,
            Integer odometerIn,
            String vehicleCondition,
            String customerNote,
            String damageImageUrl
    ) {
        WorkOrder workOrder = WorkOrder.builder()
                .code(codeGenerator.nextWorkOrderCode())
                .bookingId(bookingId)
                .customerId(customerId)
                .vehicleId(vehicleId)
                .vehicleBrandSnapshot(vehicleBrandSnapshot)
                .vehicleModelSnapshot(vehicleModelSnapshot)
                .advisorId(advisorId)
                .status(WorkOrderStatus.CREATED)
                .odometerIn(odometerIn)
                .vehicleCondition(vehicleCondition)
                .customerNote(customerNote)
                .damageImageUrl(damageImageUrl)
                .build();
        workOrderRepository.saveAndFlush(workOrder);
        historyRepository.save(WorkOrderStatusHistory.builder()
                .workOrder(workOrder)
                .statusFrom(null)
                .statusTo(WorkOrderStatus.CREATED.name())
                .changedBy(advisorId)
                .note("Vehicle checked in")
                .build());
        return workOrder;
    }
}
