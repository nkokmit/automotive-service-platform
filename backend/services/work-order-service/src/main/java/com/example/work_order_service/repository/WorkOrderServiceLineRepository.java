package com.example.work_order_service.repository;

import com.example.work_order_service.entity.WorkOrderServiceLine;
import com.example.work_order_service.enums.WorkOrderServiceStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.Collection;
import java.util.UUID;

public interface WorkOrderServiceLineRepository extends JpaRepository<WorkOrderServiceLine, UUID> {

    List<WorkOrderServiceLine> findByEstimate_IdOrderByCreatedAtAsc(UUID estimateId);

    void deleteAllByEstimate_Id(UUID estimateId);

    List<WorkOrderServiceLine> findByEstimate_WorkOrder_IdOrderByCreatedAtAsc(UUID workOrderId);

    @Query("""
            select estimate.workOrder.id as workOrderId, serviceLine.snapshotName as snapshotName
            from WorkOrderServiceLine serviceLine
            join serviceLine.estimate estimate
            where estimate.workOrder.id in :workOrderIds
              and serviceLine.status = com.example.work_order_service.enums.WorkOrderServiceStatus.COMPLETED
            order by serviceLine.createdAt asc, serviceLine.id asc
            """)
    List<CompletedServiceLineProjection> findCompletedSnapshotsByWorkOrderIds(
            @Param("workOrderIds") Collection<UUID> workOrderIds);

    /**
     * Dòng dịch vụ đã hoàn thành của một phiếu, kèm id dòng để khách chấm điểm
     * riêng từng dịch vụ khi gửi đánh giá.
     */
    @Query("""
            select serviceLine.id as serviceLineId,
                   serviceLine.serviceId as serviceId,
                   serviceLine.snapshotName as snapshotName
            from WorkOrderServiceLine serviceLine
            where serviceLine.estimate.workOrder.id = :workOrderId
              and serviceLine.status = com.example.work_order_service.enums.WorkOrderServiceStatus.COMPLETED
            order by serviceLine.createdAt asc, serviceLine.id asc
            """)
    List<CompletedServiceLineProjection> findCompletedLinesByWorkOrderId(
            @Param("workOrderId") UUID workOrderId);

    Optional<WorkOrderServiceLine> findByIdAndEstimate_Id(UUID id, UUID estimateId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select serviceLine from WorkOrderServiceLine serviceLine where serviceLine.id = :id")
    Optional<WorkOrderServiceLine> findByIdForUpdate(@Param("id") UUID id);

    List<WorkOrderServiceLine> findByAssignedTechIdOrderByCreatedAtAsc(UUID assignedTechId);

    List<WorkOrderServiceLine> findByAssignedTechIdAndStatusOrderByCreatedAtAsc(
            UUID assignedTechId,
            WorkOrderServiceStatus status);

    /**
     * Các dòng dịch vụ của cùng một báo giá, sắp xếp theo thứ tự tạo.
     *
     * <p>Thứ tự này quyết định khung giờ dự kiến của từng dòng: các dòng
     * chạy nối tiếp nhau từ {@code booking.startAt}.
     */
    @Query("""
            select serviceLine from WorkOrderServiceLine serviceLine
            where serviceLine.estimate.id = :estimateId
            order by serviceLine.createdAt asc, serviceLine.id asc
            """)
    List<WorkOrderServiceLine> findByEstimateIdOrdered(@Param("estimateId") UUID estimateId);
}
