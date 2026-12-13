package com.example.work_order_service.repository;

import com.example.work_order_service.entity.WarrantyCertificate;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface WarrantyCertificateRepository extends JpaRepository<WarrantyCertificate, UUID> {

    /**
     * Phiếu bảo hành của một khách hàng, mới nhất trước.
     *
     * <p>{@code @EntityGraph} nạp sẵn {@code workOrder} để tránh N+1 query
     * khi map sang response (mỗi dòng đều cần mã phiếu sửa chữa).
     */
    @EntityGraph(attributePaths = "workOrder")
    Page<WarrantyCertificate> findByCustomerIdOrderByIssuedAtDesc(UUID customerId, Pageable pageable);

    /**
     * Toàn bộ phiếu bảo hành của cửa hàng, mới nhất trước.
     */
    @EntityGraph(attributePaths = "workOrder")
    @Query("""
            select certificate from WarrantyCertificate certificate
            order by certificate.issuedAt desc, certificate.id desc
            """)
    Page<WarrantyCertificate> searchAll(Pageable pageable);

    /**
     * Phiếu bảo hành còn hiệu lực (hạn chưa qua).
     */
    @EntityGraph(attributePaths = "workOrder")
    @Query("""
            select certificate from WarrantyCertificate certificate
            where certificate.expiresAt > :now
            order by certificate.issuedAt desc, certificate.id desc
            """)
    Page<WarrantyCertificate> searchActive(
            @Param("now") Instant now,
            Pageable pageable);

    /**
     * Phiếu bảo hành đã quá hạn.
     */
    @EntityGraph(attributePaths = "workOrder")
    @Query("""
            select certificate from WarrantyCertificate certificate
            where certificate.expiresAt <= :now
            order by certificate.issuedAt desc, certificate.id desc
            """)
    Page<WarrantyCertificate> searchExpired(
            @Param("now") Instant now,
            Pageable pageable);

    /**
     * Phiếu bảo hành thuộc các Work Order đã cho.
     *
     * <p>Dùng để lấy phiếu theo danh sách phiếu (VD: chi tiết phiếu cho khách).
     */
    List<WarrantyCertificate> findByWorkOrder_IdIn(Collection<UUID> workOrderIds);

    /**
     * Các phiếu bảo hành đã quá hạn (dùng để đối soát/audit).
     */
    List<WarrantyCertificate> findByExpiresAtBefore(Instant expiresAt);

    boolean existsByServiceLineId(UUID serviceLineId);
}