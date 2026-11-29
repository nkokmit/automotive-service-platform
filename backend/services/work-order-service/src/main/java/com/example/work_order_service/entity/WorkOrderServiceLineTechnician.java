package com.example.work_order_service.entity;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/**
 * Một kỹ thuật viên được phân công cho một dòng dịch vụ.
 *
 * <p>Thay thế mô hình "một dòng = một thợ" bằng "một dòng = N thợ", khớp với
 * {@code required_techs} của dịch vụ. Ví dụ dịch vụ cần 2 kỹ thuật viên sẽ có
 * 2 dòng ở đây.
 */
@Entity
@Table(name = "work_order_service_line_technicians")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WorkOrderServiceLineTechnician {

    @EmbeddedId
    private WorkOrderServiceLineTechnicianId id;

    /**
     * Dòng dịch vụ được phân công. Chỉ dùng để điều hướng trong JPQL — khóa
     * thật nằm ở {@link #id}.
     */
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "service_line_id", nullable = false, insertable = false, updatable = false)
    private WorkOrderServiceLine serviceLine;

    /**
     * Thợ chính của dòng dịch vụ.
     *
     * <p>Đồng bộ với {@code work_order_services.assigned_tech_id} để các màn
     * hình cũ (lọc "Việc của tôi", lọc theo thợ) tiếp tục hoạt động đúng.
     */
    @Column(name = "is_primary", nullable = false)
    @Builder.Default
    private Boolean isPrimary = Boolean.FALSE;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        createdAt = now;
        if (isPrimary == null) {
            isPrimary = Boolean.FALSE;
        }
    }

    public UUID getServiceLineId() {
        return id == null ? null : id.getServiceLineId();
    }

    public UUID getStaffId() {
        return id == null ? null : id.getStaffId();
    }
}
