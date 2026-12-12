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
 * Điểm đánh giá riêng cho một dòng dịch vụ trong phiếu.
 *
 * <p>Bổ sung cho đánh giá tổng ở {@link WorkOrderFeedback}, không thay thế nó:
 * khách có thể chấm chung cả phiếu, chấm từng dịch vụ, hoặc cả hai.
 */
@Entity
@Table(name = "work_order_service_feedback")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WorkOrderServiceFeedback {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "id", length = 36, updatable = false, nullable = false)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "feedback_id", nullable = false)
    private WorkOrderFeedback feedback;

    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "service_line_id", length = 36, nullable = false, updatable = false)
    private UUID serviceLineId;

    /**
     * Snapshot của catalog service id tại thời điểm đánh giá - dùng để thống kê
     * theo dịch vụ mà không phải join lại work_order_services.
     */
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "service_id", length = 36, nullable = false, updatable = false)
    private UUID serviceId;

    @Column(name = "rating", nullable = false)
    private Integer rating;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    void onCreate() {
        createdAt = Instant.now();
    }
}
