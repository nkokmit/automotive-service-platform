package com.example.work_order_service.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.io.Serializable;

/**
 * Khóa hợp thành của {@link DocumentCodeSequence}: cặp tiền tố + ngày.
 *
 * <p>Được tách thành file riêng (thay vì nested class) vì {@code @EmbeddedId}
 * phải tham chiếu được từ chính lớp được annotate.
 */
@Embeddable
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class DocumentCodeSequenceId implements Serializable {

    @Column(name = "prefix", length = 10, nullable = false)
    private String prefix;

    @Column(name = "date_part", length = 8, nullable = false)
    private String datePart;
}
