package com.example.work_order_service.entity;

import com.example.work_order_service.enums.WorkOrderServiceStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "work_order_services")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WorkOrderServiceLine {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "id", length = 36, updatable = false, nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "estimate_id", nullable = false)
    private Estimate estimate;

    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "service_id", length = 36, nullable = false)
    private UUID serviceId;

    @Column(name = "snapshot_name", length = 150, nullable = false)
    private String snapshotName;

    @Column(name = "duration_minutes", nullable = false)
    private Integer durationMinutes;

    @Column(name = "required_techs", nullable = false)
    private Integer requiredTechs;

    @Column(name = "unit_price", precision = 12, scale = 2, nullable = false)
    private BigDecimal unitPrice;

    @Column(name = "total_price", precision = 15, scale = 2, nullable = false)
    private BigDecimal totalPrice;

    /**
     * Snapshot số tháng bảo hành của dịch vụ tại lúc thêm vào báo giá.
     *
     * <p>0 = không bảo hành. Hạn bảo hành do {@code inventory-service} sở hữu
     * ({@code services.warranty_months}); chụp lại vào đây để khi catalog đổi
     * hạn sau này, các phiếu đã tạo vẫn giữ đúng hạn đã cam kết với khách.
     */
    @Column(name = "warranty_months", nullable = false)
    @Builder.Default
    private Integer warrantyMonths = 0;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.ENUM)
    @Column(name = "status", nullable = false)
    @Builder.Default
    private WorkOrderServiceStatus status = WorkOrderServiceStatus.PENDING;

    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "assigned_tech_id", length = 36)
    private UUID assignedTechId;

    /**
     * Khung giờ dự kiến mà dòng dịch vụ này chiếm của kỹ thuật viên.
     *
     * <p>Được chốt lúc phân công: {@code [plannedStartAt, plannedEndAt)}. Dùng
     * để phát hiện xung đột khi gán trùng một thợ cho hai phiếu có thời gian
     * chồng lấn.
     */
    @Column(name = "planned_start_at")
    private Instant plannedStartAt;

    @Column(name = "planned_end_at")
    private Instant plannedEndAt;

    @Column(name = "completed_at")
    private Instant completedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        createdAt = now;
        updatedAt = now;
        if (status == null) {
            status = WorkOrderServiceStatus.PENDING;
        }
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }
}
