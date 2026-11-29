package com.example.work_order_service.entity;

import jakarta.persistence.Column;
import jakarta.persistence.EmbeddedId;
import jakarta.persistence.Entity;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/**
 * Bộ đếm sinh mã chứng từ theo ngày.
 *
 * <p>Khoá chính gồm {@code prefix} + {@code datePart} nên mỗi ngày mỗi loại
 * chứng từ có một chuỗi số thứ tự riêng, bắt đầu lại từ 1.
 */
@Entity
@Table(name = "document_code_sequences")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DocumentCodeSequence {

    @EmbeddedId
    private DocumentCodeSequenceId id;

    @Column(name = "last_sequence", nullable = false)
    @Builder.Default
    private Long lastSequence = 0L;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @PrePersist
    void onCreate() {
        if (updatedAt == null) {
            updatedAt = Instant.now();
        }
        if (lastSequence == null) {
            lastSequence = 0L;
        }
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = Instant.now();
    }
}
