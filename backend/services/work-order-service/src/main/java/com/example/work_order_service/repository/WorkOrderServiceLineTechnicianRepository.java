package com.example.work_order_service.repository;

import com.example.work_order_service.entity.WorkOrderServiceLineTechnician;
import com.example.work_order_service.entity.WorkOrderServiceLineTechnicianId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface WorkOrderServiceLineTechnicianRepository
        extends JpaRepository<WorkOrderServiceLineTechnician, WorkOrderServiceLineTechnicianId> {

    List<WorkOrderServiceLineTechnician> findByIdServiceLineId(UUID serviceLineId);

    List<WorkOrderServiceLineTechnician> findByIdServiceLineIdIn(Collection<UUID> serviceLineIds);

    void deleteAllByIdServiceLineId(UUID serviceLineId);

    /**
     * Các dòng dịch vụ đang chiếm kỹ thuật viên {@code staffId} trong khoảng
     * thời gian chồng lấn với {@code [windowStart, windowEnd)}.
     *
     * <p>Chỉ tính dòng ở trạng thái {@code APPROVED} hoặc {@code IN_PROGRESS} -
     * dòng {@code COMPLETED} đã xong việc nên không còn chiếm nhân lực, còn
     * dòng {@code PENDING} chưa được duyệt thì chưa chốt thợ.
     *
     * <p>Dùng điều kiện chồng lấn chuẩn: {@code a.start < b.end AND b.start < a.end}.
     */
    @Query("""
            select technician from WorkOrderServiceLineTechnician technician
            join fetch technician.serviceLine line
            where technician.id.staffId = :staffId
              and line.status in (com.example.work_order_service.enums.WorkOrderServiceStatus.APPROVED,
                                  com.example.work_order_service.enums.WorkOrderServiceStatus.IN_PROGRESS)
              and line.plannedStartAt is not null
              and line.plannedEndAt is not null
              and line.plannedStartAt < :windowEnd
              and line.plannedEndAt > :windowStart
            """)
    List<WorkOrderServiceLineTechnician> findConflictingAssignments(
            @Param("staffId") UUID staffId,
            @Param("windowStart") Instant windowStart,
            @Param("windowEnd") Instant windowEnd);

    /**
     * Mọi phân công (tất cả thợ) có dòng dịch vụ chồng lấn với
     * {@code [windowStart, windowEnd)}, cùng trạng thái hợp lệ như
     * {@link #findConflictingAssignments}. Dùng để dựng bảng tải công việc.
     */
    @Query("""
            select technician from WorkOrderServiceLineTechnician technician
            join fetch technician.serviceLine line
            join fetch line.estimate estimate
            join fetch estimate.workOrder
            where line.status in (com.example.work_order_service.enums.WorkOrderServiceStatus.APPROVED,
                                  com.example.work_order_service.enums.WorkOrderServiceStatus.IN_PROGRESS)
              and line.plannedStartAt is not null
              and line.plannedEndAt is not null
              and line.plannedStartAt < :windowEnd
              and line.plannedEndAt > :windowStart
            order by technician.id.staffId asc, line.plannedStartAt asc
            """)
    List<WorkOrderServiceLineTechnician> findActiveAssignmentsOverlapping(
            @Param("windowStart") Instant windowStart,
            @Param("windowEnd") Instant windowEnd);

    /**
     * Tất cả các kỹ thuật viên đang được gán cho dòng dịch vụ này, kèm thợ
     * chính. Dùng để dựng danh sách thợ của một dòng khi trả về API.
     */
    @Query("""
            select technician from WorkOrderServiceLineTechnician technician
            where technician.id.serviceLineId in :serviceLineIds
            order by technician.isPrimary desc, technician.createdAt asc
            """)
    List<WorkOrderServiceLineTechnician> findByServiceLineIds(
            @Param("serviceLineIds") Collection<UUID> serviceLineIds);
}
