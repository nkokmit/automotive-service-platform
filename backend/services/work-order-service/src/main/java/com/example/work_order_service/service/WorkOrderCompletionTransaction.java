package com.example.work_order_service.service;

import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.entity.WorkOrderPartLine;
import com.example.work_order_service.entity.WorkOrderServiceLine;
import com.example.work_order_service.entity.WorkOrderStatusHistory;
import com.example.work_order_service.enums.WorkOrderPartStatus;
import com.example.work_order_service.enums.WorkOrderServiceStatus;
import com.example.work_order_service.enums.WorkOrderStatus;
import com.example.work_order_service.exception.ApiException;
import com.example.work_order_service.exception.ErrorCode;
import com.example.work_order_service.messaging.event.WorkOrderCompletedEvent;
import com.example.work_order_service.messaging.event.WorkOrderCompletedPartItem;
import com.example.work_order_service.messaging.event.WorkOrderCompletedServiceItem;
import com.example.work_order_service.messaging.producer.WorkOrderCompletedEventPublisher;
import com.example.work_order_service.repository.WorkOrderPartLineRepository;
import com.example.work_order_service.repository.WorkOrderRepository;
import com.example.work_order_service.repository.WorkOrderServiceLineRepository;
import com.example.work_order_service.repository.WorkOrderServiceLineTechnicianRepository;
import com.example.work_order_service.repository.WorkOrderStatusHistoryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class WorkOrderCompletionTransaction {

    private final WorkOrderRepository workOrderRepository;
    private final WorkOrderServiceLineRepository serviceLineRepository;
    private final WorkOrderPartLineRepository partLineRepository;
    private final WorkOrderStatusHistoryRepository historyRepository;
    private final WorkOrderPartTransaction partTransaction;
    private final WorkOrderCompletedEventPublisher eventPublisher;
    private final WorkOrderServiceLineTechnicianRepository technicianRepository;
    private final WarrantyCertificateService warrantyCertificateService;

    /**
     * Hoàn thành Work Order theo luồng chuẩn.
     *
     * <p>Bắt buộc mọi service line đã COMPLETED hoặc REJECTED và mọi part line
     * đã được quyết định - nếu không, trả lỗi 409.
     */
    @Transactional
    public void complete(UUID workOrderId, UUID changedBy) {
        completeInternal(workOrderId, changedBy, false);
    }

    /**
     * Hoàn thành Work Order, cho phép đóng nốt các hạng mục chưa được kỹ thuật
     * viên bấm "Hoàn thành".
     *
     * <p>Dành cho tư vấn viên khi kỹ thuật viên đã làm xong thực tế nhưng
     * chưa cập nhật trên hệ thống (hoặc kỹ thuật viên đã nghỉ / rời xưởng).
     * Xem {@link #completeInternal} để biết chi tiết cách xử lý.
     */
    @Transactional
    public void completeForce(UUID workOrderId, UUID changedBy) {
        completeInternal(workOrderId, changedBy, true);
    }

    /**
     * Thực thi việc hoàn thành Work Order.
     *
     * @param force khi {@code true}, các hạng mục dịch vụ chưa được kỹ thuật viên
     *              đánh dấu hoàn thành sẽ được đóng nốt tự động:
     *              <ul>
     *                 <li>Service line {@code APPROVED} / {@code IN_PROGRESS} →
     *                     {@code COMPLETED} (xem như thợ đã làm xong).</li>
     *                 <li>Service line {@code PENDING} → {@code REJECTED}: khách
     *                     chưa duyệt hạng mục này nên coi như không thực hiện,
     *                     và <b>không được tính tiền</b> (billing chỉ tính các
     *                     dòng {@code COMPLETED}).</li>
     *                 <li>Part line {@code PENDING} / {@code APPROVED} →
     *                     {@code REJECTED} để không còn chờ giữ kho; các phần
     *                     đang giữ chỗ sẽ được giải phóng bằng
     *                     {@link WorkOrderPartTransaction#releaseOutstandingParts}.</li>
     *              </ul>
     *              Khi {@code false}, mọi hạng mục chưa xong sẽ gây lỗi 409.
     */
    private void completeInternal(UUID workOrderId, UUID changedBy, boolean force) {
        WorkOrder workOrder = workOrderRepository.findByIdForUpdate(workOrderId)
                .orElseThrow(() -> new ApiException(ErrorCode.WORK_ORDER_NOT_FOUND));
        if (workOrder.getStatus() != WorkOrderStatus.IN_PROGRESS) {
            throw new ApiException(ErrorCode.INVALID_WORK_ORDER_STATUS_TRANSITION,
                    "Chỉ có thể hoàn thành Work Order đang IN_PROGRESS");
        }

        List<WorkOrderServiceLine> serviceLines =
                serviceLineRepository.findByEstimate_WorkOrder_IdOrderByCreatedAtAsc(workOrderId);

        if (force) {
            closeOutstandingServiceLines(serviceLines);
        }

        if (serviceLines.stream().anyMatch(line -> line.getStatus() != WorkOrderServiceStatus.COMPLETED
                && line.getStatus() != WorkOrderServiceStatus.REJECTED)) {
            throw new ApiException(ErrorCode.INVALID_WORK_ORDER_STATUS_TRANSITION,
                    "Tất cả Service Line cần thực hiện phải COMPLETED");
        }

        // Không cho "Hoàn thành" khi có việc đã làm mà chưa gán thợ nào: phiếu
        // như vậy không quy được công cho ai và thường là dấu hiệu bấm nhầm.
        // Đường force (tư vấn viên có quyền cao hơn) được bỏ qua kiểm tra này.
        if (!force) {
            requireTechnicianOnEveryCompletedLine(serviceLines);
        }

        List<WorkOrderPartLine> partLines =
                partLineRepository.findByEstimate_WorkOrder_IdOrderByCreatedAtAsc(workOrderId);

        if (force) {
            closeOutstandingPartLines(partLines);
        }

        if (partLines.stream().anyMatch(line -> line.getStatus() == WorkOrderPartStatus.PENDING
                || line.getStatus() == WorkOrderPartStatus.APPROVED)) {
            throw new ApiException(ErrorCode.INVALID_WORK_ORDER_STATUS_TRANSITION,
                    "Các Part Line phải được quyết định và xử lý reservation trước khi hoàn thành");
        }

        Instant completedAt = Instant.now();
        // Đi thẳng sang PENDING_PAYMENT: COMPLETED từng được ghi ở đây rồi bị ghi
        // đè ngay sau đó trong cùng transaction, nên người dùng không bao giờ thấy
        // nó và lịch sử có 2 dòng cùng thời điểm. "Sửa xong" và "chờ thu tiền" là
        // cùng một mốc nghiệp vụ.
        workOrder.setStatus(WorkOrderStatus.PENDING_PAYMENT);
        workOrderRepository.saveAndFlush(workOrder);
        historyRepository.save(statusHistory(
                workOrder, WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.PENDING_PAYMENT, changedBy,
                force ? "Work Order repair completed on behalf of technician; ready for billing"
                        : "Work Order repair completed; ready for billing"));

        partTransaction.releaseOutstandingParts(workOrderId, changedBy);

        // Sinh phiếu bảo hành cho các hạng mục dịch vụ đã hoàn thành có bảo
        // hành. Gọi trong cùng transaction với việc đóng phiếu: nếu sinh phiếu
        // lỗi thì phiếu không hoàn thành, không để lại trạng thái nửa chừng.
        // Chỉ dòng COMPLETED mới được bảo hành - dòng REJECTED là hạng mục
        // khách không duyệt nên không thực hiện.
        warrantyCertificateService.issueCertificates(
                workOrder,
                serviceLines.stream()
                        .filter(line -> line.getStatus() == WorkOrderServiceStatus.COMPLETED)
                        .toList());

        List<WorkOrderCompletedServiceItem> completedServices = serviceLines.stream()
                .filter(line -> line.getStatus() == WorkOrderServiceStatus.COMPLETED)
                .map(this::toCompletedServiceItem)
                .toList();
        List<WorkOrderCompletedPartItem> issuedParts = partLines.stream()
                .filter(line -> line.getIssuedQuantity() != null && line.getIssuedQuantity() > 0)
                .map(this::toCompletedPartItem)
                .toList();
        BigDecimal totalAmount = completedServices.stream()
                .map(WorkOrderCompletedServiceItem::totalPrice)
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .add(issuedParts.stream()
                        .map(WorkOrderCompletedPartItem::totalPrice)
                        .reduce(BigDecimal.ZERO, BigDecimal::add));

        eventPublisher.publish(new WorkOrderCompletedEvent(
                UUID.randomUUID(),
                workOrder.getId(),
                workOrder.getCode(),
                workOrder.getCustomerId(),
                workOrder.getVehicleId(),
                completedServices,
                issuedParts,
                totalAmount,
                completedAt));
    }

    /**
     * Mỗi dòng dịch vụ đã thực hiện phải có ít nhất một kỹ thuật viên được gán.
     *
     * <p>Chỉ kiểm tra dòng {@code COMPLETED}: dòng {@code REJECTED} là hạng mục
     * khách không duyệt nên không ai cần làm. Lỗi trả về liệt kê tên các dòng
     * thiếu thợ để tư vấn viên biết phải gán ai.
     */
    private void requireTechnicianOnEveryCompletedLine(List<WorkOrderServiceLine> serviceLines) {
        List<UUID> completedIds = serviceLines.stream()
                .filter(line -> line.getStatus() == WorkOrderServiceStatus.COMPLETED)
                .map(WorkOrderServiceLine::getId)
                .toList();
        if (completedIds.isEmpty()) {
            return;
        }
        Set<UUID> assignedLineIds = technicianRepository
                .findByServiceLineIds(completedIds)
                .stream()
                .map(technician -> technician.getServiceLineId())
                .collect(Collectors.toSet());
        List<String> unassigned = serviceLines.stream()
                .filter(line -> line.getStatus() == WorkOrderServiceStatus.COMPLETED)
                .filter(line -> !assignedLineIds.contains(line.getId()))
                .map(line -> line.getSnapshotName() == null
                        ? line.getId().toString()
                        : line.getSnapshotName())
                .toList();
        if (!unassigned.isEmpty()) {
            throw new ApiException(ErrorCode.INVALID_WORK_ORDER_STATUS_TRANSITION,
                    "Cần gán kỹ thuật viên cho các hạng mục đã hoàn thành trước khi chốt phiếu: "
                            + String.join(", ", unassigned));
        }
    }

    /**
     * Đóng nốt các dòng dịch vụ chưa được kỹ thuật viên bấm "Hoàn thành".
     *
     * <p>Chỉ ghi trạng thái cho dòng đang chờ xử lý; dòng đã {@code COMPLETED}
     * hoặc {@code REJECTED} giữ nguyên.
     */
    private void closeOutstandingServiceLines(List<WorkOrderServiceLine> serviceLines) {
        for (WorkOrderServiceLine line : serviceLines) {
            WorkOrderServiceStatus status = line.getStatus();
            if (status == WorkOrderServiceStatus.APPROVED
                    || status == WorkOrderServiceStatus.IN_PROGRESS) {
                line.setStatus(WorkOrderServiceStatus.COMPLETED);
                line.setCompletedAt(Instant.now());
            } else if (status == WorkOrderServiceStatus.PENDING) {
                // Khách chưa duyệt hạng mục → không thực hiện, không tính tiền.
                line.setStatus(WorkOrderServiceStatus.REJECTED);
            }
        }
        serviceLineRepository.saveAll(serviceLines);
    }

    /**
     * Bỏ các dòng phụ tùng chưa được quyết định để không còn chờ giữ kho.
     *
     * <p>Các dòng đang giữ chỗ ({@code RESERVED} / {@code PARTIALLY_RESERVED})
     * được giữ lại - chúng sẽ được giải phóng bằng
     * {@link WorkOrderPartTransaction#releaseOutstandingParts} sau khi phiếu
     * chuyển sang COMPLETED.
     */
    private void closeOutstandingPartLines(List<WorkOrderPartLine> partLines) {
        for (WorkOrderPartLine line : partLines) {
            WorkOrderPartStatus status = line.getStatus();
            if (status == WorkOrderPartStatus.PENDING || status == WorkOrderPartStatus.APPROVED) {
                line.setStatus(WorkOrderPartStatus.REJECTED);
            }
        }
        partLineRepository.saveAll(partLines);
    }

    private WorkOrderStatusHistory statusHistory(
            WorkOrder workOrder,
            WorkOrderStatus from,
            WorkOrderStatus to,
            UUID changedBy,
            String note
    ) {
        return WorkOrderStatusHistory.builder()
                .workOrder(workOrder)
                .statusFrom(from.name())
                .statusTo(to.name())
                .changedBy(changedBy)
                .note(note)
                .build();
    }

    private WorkOrderCompletedServiceItem toCompletedServiceItem(WorkOrderServiceLine line) {
        return new WorkOrderCompletedServiceItem(
                line.getId(),
                line.getServiceId(),
                line.getSnapshotName(),
                line.getUnitPrice(),
                line.getTotalPrice());
    }

    private WorkOrderCompletedPartItem toCompletedPartItem(WorkOrderPartLine line) {
        int quantity = line.getIssuedQuantity();
        return new WorkOrderCompletedPartItem(
                line.getId(),
                line.getPartId(),
                line.getSnapshotName(),
                line.getSnapshotSku(),
                line.getSnapshotUnit(),
                quantity,
                line.getUnitPrice(),
                line.getUnitPrice().multiply(BigDecimal.valueOf(quantity)));
    }
}
