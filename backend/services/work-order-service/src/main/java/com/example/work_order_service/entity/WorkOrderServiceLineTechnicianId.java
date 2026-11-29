package com.example.work_order_service.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import lombok.AllArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.io.Serializable;
import java.util.UUID;

/**
 * Khóa hợp thành của {@link WorkOrderServiceLineTechnician}: cặp dòng dịch vụ
 * + kỹ thuật viên.
 *
 * <p>Được tách thành file riêng (thay vì nested class) vì {@code @EmbeddedId}
 * phải tham chiếu được từ chính lớp được annotate.
 */
@Embeddable
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class WorkOrderServiceLineTechnicianId implements Serializable {

    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "service_line_id", length = 36, nullable = false)
    private UUID serviceLineId;

    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "staff_id", length = 36, nullable = false)
    private UUID staffId;
}
