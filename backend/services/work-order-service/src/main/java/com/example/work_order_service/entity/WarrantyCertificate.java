package com.example.work_order_service.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.UUID;

/**
 * Phiếu bảo hành cho một hạng mục dịch vụ đã hoàn thành.
 *
 * <p>Được sinh tự động khi Work Order chuyển sang {@code PENDING_PAYMENT}
 * (xem {@code WorkOrderCompletionTransaction}). Mỗi dòng dịch vụ có bảo hành
 * tạo đúng một phiếu - bảo đảm bằng UNIQUE {@code service_line_id}.
 *
 * <p>{@code customerId}, {@code vehicleId} và {@code serviceId} thuộc service
 * khác nên chỉ lưu dạng UUID, không có JPA relationship hay foreign key
 * (GLOBAL_RULES §2). Riêng {@code workOrder} là quan hệ nội bộ nên có FK.
 *
 * <p>Hạn bảo hành được chụp lại từ dòng dịch vụ
 * ({@code work_order_services.warranty_months}) tại lúc thêm dịch vụ vào
 * báo giá - nhờ vậy khi admin đổi hạn của dịch vụ sau này, phiếu đã cấp vẫn
 * giữ đúng hạn đã cam kết với khách.
 */
@Entity
@Table(name = "warranty_certificates")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WarrantyCertificate {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "id", length = 36, updatable = false, nullable = false)
    private UUID id;

    /**
     * Quan hệ nội bộ: Work Order sinh ra phiếu bảo hành này.
     */
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "work_order_id", nullable = false)
    private WorkOrder workOrder;

    /**
     * Dòng dịch vụ đã hoàn thành sinh ra phiếu bảo hành này.
     *
     * <p>Cột là {@code VARCHAR(36)} nên phải khai báo {@code @JdbcTypeCode} -
     * nếu không Hibernate sẽ mặc định map UUID thành {@code binary(36)} và
     * validate fail.
     */
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "service_line_id", length = 36, nullable = false, unique = true)
    private UUID serviceLineId;

    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "customer_id", length = 36, nullable = false)
    private UUID customerId;

    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "vehicle_id", length = 36, nullable = false)
    private UUID vehicleId;

    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "service_id", length = 36, nullable = false)
    private UUID serviceId;

    @Column(name = "service_name", length = 150, nullable = false)
    private String serviceName;

    @Column(name = "work_order_code", length = 50, nullable = false)
    private String workOrderCode;

    @Column(name = "warranty_months", nullable = false)
    private Integer warrantyMonths;

    @Column(name = "issued_at", nullable = false)
    private Instant issuedAt;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }
}