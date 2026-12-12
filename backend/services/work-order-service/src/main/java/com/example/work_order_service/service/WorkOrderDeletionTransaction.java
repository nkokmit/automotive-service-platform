package com.example.work_order_service.service;

import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.entity.WorkOrderPartLine;
import com.example.work_order_service.enums.WorkOrderPartStatus;
import com.example.work_order_service.enums.WorkOrderStatus;
import com.example.work_order_service.exception.ApiException;
import com.example.work_order_service.exception.ErrorCode;
import com.example.work_order_service.messaging.event.PartReservationItem;
import com.example.work_order_service.messaging.event.PartsReleaseRequestedEvent;
import com.example.work_order_service.messaging.event.WorkOrderCanceledEvent;
import com.example.work_order_service.messaging.producer.PartsReleaseRequestPublisher;
import com.example.work_order_service.messaging.producer.WorkOrderCanceledEventPublisher;
import com.example.work_order_service.repository.EstimateRepository;
import com.example.work_order_service.repository.WorkOrderPartLineRepository;
import com.example.work_order_service.repository.WorkOrderRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Xoá một Work Order cùng toàn bộ dữ liệu phụ thuộc.
 *
 * <p><b>Vì sao cần xoá được?</b> Nhân viên tư vấn thường tạo nhầm phiếu khi
 * khách đặt lịch sai ngày hoặc xe gửi nhầm. Nếu không có chức năng xoá, phiếu
 * nhầm sẽ nằm vĩnh viễn trong danh sách và gây rối báo cáo.
 *
 * <p><b>Quy tắc an toàn:</b>
 * <ul>
 *   <li>Chỉ xoá được phiếu ở trạng thái <b>CREATED / DIAGNOSING /
 *       PENDING_APPROVAL</b> - tức là phiếu chưa bắt đầu sửa xe. Sửa xe rồi
 *       thì dữ liệu đã có giá trị thực tế (đã cấp phụ tùng, đã lên hóa đơn),
 *       xoá đi là mất dấu vết.</li>
 *   <li>Phụ tùng đang giữ chỗ trong kho được giải phóng trước khi xoá.</li>
 *   <li>Các bản ghi con (dòng dịch vụ, dòng phụ tùng, lịch sử trạng thái,
 *       đánh giá) bị xoá theo nhờ ràng buộc {@code ON DELETE CASCADE} đã khai
 *       trong schema.</li>
 * </ul>
 */
@Service
@RequiredArgsConstructor
public class WorkOrderDeletionTransaction {

    private final WorkOrderRepository workOrderRepository;
    private final EstimateRepository estimateRepository;
    private final WorkOrderPartLineRepository partLineRepository;
    private final PartsReleaseRequestPublisher releaseRequestPublisher;
    private final WorkOrderCanceledEventPublisher canceledEventPublisher;

    /**
     * Xoá Work Order và giải phóng phụ tùng đang giữ chỗ.
     *
     * @throws ApiException khi phiếu đã sang giai đoạn sửa xe
     */
    @Transactional
    public void delete(UUID workOrderId, UUID deletedBy) {
        WorkOrder workOrder = workOrderRepository.findByIdForUpdate(workOrderId)
                .orElseThrow(() -> new ApiException(ErrorCode.WORK_ORDER_NOT_FOUND));

        WorkOrderStatus status = workOrder.getStatus();
        if (status != WorkOrderStatus.CREATED
                && status != WorkOrderStatus.DIAGNOSING
                && status != WorkOrderStatus.PENDING_APPROVAL) {
            throw new ApiException(ErrorCode.WORK_ORDER_NOT_DELETABLE,
                    "Chỉ có thể xoá phiếu chưa bắt đầu sửa xe (Mới tạo, Đang chẩn đoán hoặc Chờ duyệt). "
                            + "Phiếu đã sửa xe chỉ nên huỷ (Huỷ phiếu) để giữ dấu vết đối soát.");
        }

        // Giải phóng phụ tùng đang giữ chỗ - phải làm TRƯỚC khi xoá bản ghi
        // để vẫn còn đối tượng để tra cứu số lượng cần trả lại kho.
        releaseOutstandingReservations(workOrderId, deletedBy);

        // Thông báo cho billing-service huỷ hóa đơn chưa thanh toán (nếu có)
        // và booking-service nhả lịch hẹn.
        canceledEventPublisher.publish(new WorkOrderCanceledEvent(
                UUID.randomUUID(),
                workOrderId,
                Instant.now(),
                "Work Order deleted",
                workOrder.getBookingId()));

        // Xoá báo giá trước (cần xoá tường minh vì JPA không tự cascade tới
        // bảng con qua quan hệ ManyToOne), các bản ghi con khác bị xoá bởi
        // ON DELETE CASCADE trong database.
        estimateRepository.deleteAllByWorkOrder_Id(workOrderId);
        workOrderRepository.delete(workOrder);
    }

    /**
     * Gửi yêu cầu giải phóng các phụ tùng đang giữ chỗ trong kho.
     *
     * <p>Việc giải phóng thực sự diễn ra bất đồng bộ qua Kafka nên bản ghi kho
     * vẫn còn cho tới khi inventory-service xử lý xong.
     */
    private void releaseOutstandingReservations(UUID workOrderId, UUID actorId) {
        List<PartReservationItem> reservedParts =
                partLineRepository.findByEstimate_WorkOrder_IdOrderByCreatedAtAsc(workOrderId).stream()
                        .filter(this::hasOutstandingReservation)
                        .map(line -> new PartReservationItem(
                                line.getId(),
                                line.getPartId(),
                                remainingReserved(line)))
                        .toList();
        if (reservedParts.isEmpty()) {
            return;
        }
        releaseRequestPublisher.publish(new PartsReleaseRequestedEvent(
                UUID.randomUUID(), workOrderId, actorId, reservedParts));
    }

    private boolean hasOutstandingReservation(WorkOrderPartLine line) {
        return (line.getStatus() == WorkOrderPartStatus.PARTIALLY_RESERVED
                || line.getStatus() == WorkOrderPartStatus.RESERVED
                || line.getStatus() == WorkOrderPartStatus.ISSUED)
                && remainingReserved(line) > 0;
    }

    private int remainingReserved(WorkOrderPartLine line) {
        int reserved = line.getReservedQuantity() == null ? 0 : line.getReservedQuantity();
        int issued = line.getIssuedQuantity() == null ? 0 : line.getIssuedQuantity();
        int released = line.getReleasedQuantity() == null ? 0 : line.getReleasedQuantity();
        return reserved - issued - released;
    }
}
