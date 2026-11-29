package com.example.work_order_service.repository;

import com.example.work_order_service.entity.DocumentCodeSequence;
import com.example.work_order_service.entity.DocumentCodeSequenceId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DocumentCodeSequenceRepository
        extends JpaRepository<DocumentCodeSequence, DocumentCodeSequenceId> {

    /**
     * Tăng bộ đếm và trả về giá trị mới, trong **một câu lệnh nguyên tử**.
     *
     * <p>Dùng {@code INSERT ... ON DUPLICATE KEY UPDATE} nên:
     * <ul>
     *   <li>Lần đầu trong ngày: chèn dòng mới với {@code last_sequence = 1}.</li>
     *   <li>Các lần sau: tăng {@code last_sequence} lên 1.</li>
     * </ul>
     * MySQL thực thi câu lệnh này dưới khoá ghi dòng tương ứng, nên hai request
     * song song không thể nhận cùng một số thứ tự — khác với cách "đọc rồi
     * ghi" vốn có thể bị race condition.
     *
     * <p>Việc sinh mã diễn ra trong cùng transaction với lưu bản ghi nên nếu
     * transaction sau thất bại, số thứ tự đã cấp sẽ được bỏ trống (không tái
     * sử dụng) — đảm bảo mã không bao giờ bị trùng.
     *
     * <p>{@code @Modifying} + {@code clearAutomatically} là bắt buộc: đây là
     * câu lệnh INSERT/UPDATE không trả về result set, nếu thiếu Hibernate sẽ
     * gọi {@code executeQuery()} và MySQL ném lỗi "cannot issue statements that
     * do not produce result sets".
     */
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query(value = """
            INSERT INTO document_code_sequences (prefix, date_part, last_sequence, updated_at)
            VALUES (:prefix, :datePart, 1, CURRENT_TIMESTAMP)
            ON DUPLICATE KEY UPDATE
                last_sequence = last_sequence + 1,
                updated_at = CURRENT_TIMESTAMP
            """, nativeQuery = true)
    void incrementSequence(@Param("prefix") String prefix, @Param("datePart") String datePart);

    /**
     * Đọc giá trị bộ đếm hiện tại sau khi {@link #incrementSequence} chạy.
     */
    @Query("select sequence.lastSequence from DocumentCodeSequence sequence "
            + "where sequence.id.prefix = :prefix and sequence.id.datePart = :datePart")
    Long findLastSequence(@Param("prefix") String prefix, @Param("datePart") String datePart);
}
