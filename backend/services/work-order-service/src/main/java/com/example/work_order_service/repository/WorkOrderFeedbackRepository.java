package com.example.work_order_service.repository;

import com.example.work_order_service.entity.WorkOrderFeedback;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WorkOrderFeedbackRepository extends JpaRepository<WorkOrderFeedback, UUID> {

    Optional<WorkOrderFeedback> findByWorkOrder_Id(UUID workOrderId);

    boolean existsByWorkOrder_Id(UUID workOrderId);

    Page<WorkOrderFeedback> findAllByOrderByCreatedAtDescIdDesc(Pageable pageable);

    @Query("""
            select sum(feedback.rating) as ratingSum, count(feedback) as reviewCount
            from WorkOrderFeedback feedback
            """)
    FeedbackAggregateProjection summarize();

    /**
     * Điểm trung bình của MỘT dịch vụ - chỉ tính các dòng chấm điểm riêng.
     *
     * <p>Trước đây query này cộng điểm TỔNG của phiếu cho mọi dịch vụ có mặt
     * trong phiếu, nên một khách chê dịch vụ A làm giảm điểm dịch vụ B. Giờ chỉ
     * tính {@code WorkOrderServiceFeedback} của đúng {@code serviceId} đó; khách
     * không chấm riêng thì dịch vụ không có điểm, thay vì bị gán điểm chung.
     */
    @Query("""
            select sum(serviceFeedback.rating) as ratingSum,
                   count(serviceFeedback) as reviewCount
            from WorkOrderServiceFeedback serviceFeedback
            where serviceFeedback.serviceId = :serviceId
            """)
    FeedbackAggregateProjection summarizeByServiceId(@Param("serviceId") UUID serviceId);

    @Query("""
            select serviceFeedback.feedback from WorkOrderServiceFeedback serviceFeedback
            where serviceFeedback.serviceId = :serviceId
            order by serviceFeedback.feedback.createdAt desc, serviceFeedback.feedback.id desc
            """)
    Page<WorkOrderFeedback> findByCompletedServiceId(@Param("serviceId") UUID serviceId, Pageable pageable);

    /**
     * Tìm đánh giá theo mức sao, dùng cho bộ lọc của màn hình quản trị.
     *
     * <p>{@code minRating} / {@code maxRating} cho phép lọc theo khoảng sao.
     * Khi truyền {@code null} thì bỏ qua điều kiện tương ứng.
     */
    @Query("""
            select feedback from WorkOrderFeedback feedback
            where (:minRating is null or feedback.rating >= :minRating)
              and (:maxRating is null or feedback.rating <= :maxRating)
            order by feedback.createdAt desc, feedback.id desc
            """)
    Page<WorkOrderFeedback> searchByRating(
            @Param("minRating") Integer minRating,
            @Param("maxRating") Integer maxRating,
            Pageable pageable);

    /**
     * Đếm số đánh giá theo từng mức sao (1..5).
     *
     * <p>Trả về một projection cho mỗi mức sao ĐANG CÓ đánh giá - mức sao
     * không có bản ghi sẽ không xuất hiện trong kết quả (service tự điền 0).
     */
    @Query("""
            select feedback.rating as rating, count(feedback) as ratingCount
            from WorkOrderFeedback feedback
            group by feedback.rating
            order by feedback.rating desc
            """)
    List<FeedbackRatingCountProjection> countByRating();
}
