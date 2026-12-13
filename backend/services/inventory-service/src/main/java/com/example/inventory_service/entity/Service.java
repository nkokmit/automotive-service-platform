package com.example.inventory_service.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "services")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Service {
    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "id", length = 36, updatable = false, nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "category_id", nullable = false)
    private ServiceCategory category;

    @Column(name = "code", length = 30, nullable = false, unique = true)
    private String code;

    @Column(name = "name", length = 150, nullable = false)
    private String name;

    /** Mô tả dịch vụ - hiển thị cho khách ở trang chi tiết dịch vụ. */
    @Column(name = "description", columnDefinition = "TEXT")
    private String description;

    @Column(name = "duration_minutes", nullable = false)
    @Builder.Default
    private Integer durationMinutes = 30;

    @Column(name = "required_techs", nullable = false)
    @Builder.Default
    private Integer requiredTechs = 1;

    @Column(name = "base_labor_price", precision = 12, scale = 2, nullable = false)
    @Builder.Default
    private BigDecimal baseLaborPrice = BigDecimal.ZERO;

    /**
     * Số tháng bảo hành cho dịch vụ này.
     *
     * <p>0 = không bảo hành. Được {@code work-order-service} snapshot vào
     * dòng dịch vụ của Work Order để sinh phiếu bảo hành khi phiếu hoàn
     * thành.
     */
    @Column(name = "warranty_months", nullable = false)
    @Builder.Default
    private Integer warrantyMonths = 0;

    @Column(name = "is_active", nullable = false)
    @Builder.Default
    private Boolean isActive = Boolean.TRUE;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        Instant now = Instant.now();
        createdAt = now;
        updatedAt = now;
        defaults();
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }

    private void defaults() {
        if (durationMinutes == null) durationMinutes = 30;
        if (requiredTechs == null) requiredTechs = 1;
        if (baseLaborPrice == null) baseLaborPrice = BigDecimal.ZERO;
        if (warrantyMonths == null) warrantyMonths = 0;
        if (isActive == null) isActive = Boolean.TRUE;
    }
}
