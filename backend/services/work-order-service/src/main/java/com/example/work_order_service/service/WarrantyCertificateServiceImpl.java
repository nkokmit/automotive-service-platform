package com.example.work_order_service.service;

import com.example.work_order_service.dto.response.WarrantyCertificatePageResponse;
import com.example.work_order_service.dto.response.WarrantyCertificateResponse;
import com.example.work_order_service.entity.WarrantyCertificate;
import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.entity.WorkOrderServiceLine;
import com.example.work_order_service.enums.WarrantyStatus;
import com.example.work_order_service.exception.ApiException;
import com.example.work_order_service.exception.ErrorCode;
import com.example.work_order_service.integration.WorkOrderIntegrationService;
import com.example.work_order_service.integration.contract.CustomerSummaryContract;
import com.example.work_order_service.integration.contract.VehicleSummaryContract;
import com.example.work_order_service.repository.WarrantyCertificateRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class WarrantyCertificateServiceImpl implements WarrantyCertificateService {

    private static final int MAX_PAGE_SIZE = 100;

    private final WarrantyCertificateRepository warrantyRepository;
    private final WorkOrderIntegrationService integrationService;

    @Override
    @Transactional
    public int issueCertificates(
            WorkOrder workOrder,
            List<WorkOrderServiceLine> completedServiceLines) {
        if (workOrder == null || completedServiceLines == null || completedServiceLines.isEmpty()) {
            return 0;
        }

        Instant issuedAt = Instant.now();
        int created = 0;

        for (WorkOrderServiceLine line : completedServiceLines) {
            Integer months = line.getWarrantyMonths();
            // Dịch vụ không có bảo hành → không sinh phiếu.
            if (months == null || months <= 0) {
                continue;
            }
            // Chống sinh trùng khi phiếu được hoàn thành nhiều lần.
            if (warrantyRepository.existsByServiceLineId(line.getId())) {
                log.info("Bỏ qua sinh phiếu bảo hành trùng: serviceLineId={}", line.getId());
                continue;
            }

            WarrantyCertificate certificate = WarrantyCertificate.builder()
                    .workOrder(workOrder)
                    .serviceLineId(line.getId())
                    .customerId(workOrder.getCustomerId())
                    .vehicleId(workOrder.getVehicleId())
                    .serviceId(line.getServiceId())
                    .serviceName(line.getSnapshotName())
                    .workOrderCode(workOrder.getCode())
                    .warrantyMonths(months)
                    .issuedAt(issuedAt)
                    .expiresAt(plusMonths(issuedAt, months))
                    .build();

            warrantyRepository.saveAndFlush(certificate);
            created++;
        }

        if (created > 0) {
            log.info("Đã sinh {} phiếu bảo hành cho Work Order {}",
                    created, workOrder.getCode());
        }
        return created;
    }

    @Override
    @Transactional(readOnly = true)
    public WarrantyCertificatePageResponse getMyCertificates(Jwt jwt, int page, int size) {
        UUID customerId = resolveCustomerId(jwt);
        Page<WarrantyCertificate> result = warrantyRepository
                .findByCustomerIdOrderByIssuedAtDesc(customerId, pageable(page, size));
        return toPageResponse(result, Map.of(), Map.of());
    }

    @Override
    @Transactional(readOnly = true)
    public WarrantyCertificatePageResponse listAll(
            WarrantyStatus status,
            int page,
            int size) {
        PageRequest pageable = pageable(page, size);
        Instant now = Instant.now();
        // Trạng thái được suy ra từ `expires_at` (DB không có cột trạng thái),
        // nên bộ lọc cũng dựa trên `expires_at` - nếu lọc theo cột riêng thì
        // kết quả sẽ lệch với trạng thái mà API trả về.
        Page<WarrantyCertificate> result;
        if (status == null) {
            result = warrantyRepository.searchAll(pageable);
        } else if (status == WarrantyStatus.ACTIVE) {
            result = warrantyRepository.searchActive(now, pageable);
        } else {
            result = warrantyRepository.searchExpired(now, pageable);
        }

        // Lấy thông tin nhận diện khách + xe theo batch để không N+1 request.
        Set<UUID> customerIds = result.getContent().stream()
                .map(WarrantyCertificate::getCustomerId)
                .collect(Collectors.toCollection(HashSet::new));
        Set<UUID> vehicleIds = result.getContent().stream()
                .map(WarrantyCertificate::getVehicleId)
                .collect(Collectors.toCollection(HashSet::new));

        Map<UUID, CustomerSummaryContract> customers =
                integrationService.getCustomersBatch(customerIds);
        Map<UUID, VehicleSummaryContract> vehicles =
                integrationService.getVehiclesBatch(vehicleIds);

        return toPageResponse(result, customers, vehicles);
    }

    /**
     * Cộng số tháng vào một mốc thời gian.
     *
     * <p>{@code Instant.plus(n, ChronoUnit.MONTHS)} không được hỗ trợ (Instant
     * chỉ cộng được với đơn vị cố định), nên quy đổi qua {@code ZonedDateTime}
     * theo UTC - trùng múi giờ lưu trữ của hệ thống.
     */
    private Instant plusMonths(Instant instant, int months) {
        return instant.atZone(ZoneOffset.UTC).plusMonths(months).toInstant();
    }

    private PageRequest pageable(int page, int size) {
        if (page < 0) {
            throw new ApiException(ErrorCode.INVALID_REQUEST, "page phải >= 0");
        }
        if (size < 1) {
            throw new ApiException(ErrorCode.INVALID_REQUEST, "size phải >= 1");
        }
        return PageRequest.of(page, Math.min(size, MAX_PAGE_SIZE));
    }

    private WarrantyCertificatePageResponse toPageResponse(
            Page<WarrantyCertificate> page,
            Map<UUID, CustomerSummaryContract> customers,
            Map<UUID, VehicleSummaryContract> vehicles) {
        return new WarrantyCertificatePageResponse(
                page.getContent().stream()
                        .map(certificate -> toResponse(certificate, customers, vehicles))
                        .toList(),
                page.getNumber(),
                page.getSize(),
                page.getTotalElements(),
                page.getTotalPages());
    }

    private WarrantyCertificateResponse toResponse(
            WarrantyCertificate certificate,
            Map<UUID, CustomerSummaryContract> customers,
            Map<UUID, VehicleSummaryContract> vehicles) {
        CustomerSummaryContract customer = customers.get(certificate.getCustomerId());
        VehicleSummaryContract vehicle = vehicles.get(certificate.getVehicleId());
        return new WarrantyCertificateResponse(
                certificate.getId(),
                certificate.getWorkOrder().getId(),
                certificate.getWorkOrderCode(),
                certificate.getServiceId(),
                certificate.getServiceName(),
                certificate.getWarrantyMonths(),
                certificate.getIssuedAt(),
                certificate.getExpiresAt(),
                resolveStatus(certificate).name(),
                vehicle == null ? null : vehicle.licensePlate(),
                customer == null ? null : customer.fullName(),
                customer == null ? null : customer.phone());
    }

    /**
     * Trạng thái hiện tại của phiếu, tính lúc đọc.
     *
     * <p>Không dựa vào cột trạng thái vì không có cột đó: DB không có job quét
     * đêm cập nhật, nên hết hạn thì mốc {@code expiresAt} đã nói đủ.
     */
    private WarrantyStatus resolveStatus(WarrantyCertificate certificate) {
        if (certificate.getExpiresAt() == null) {
            return WarrantyStatus.ACTIVE;
        }
        return certificate.getExpiresAt().isBefore(Instant.now())
                ? WarrantyStatus.EXPIRED
                : WarrantyStatus.ACTIVE;
    }

    /**
     * Lấy id khách hàng từ token của người đang đăng nhập.
     *
     * <p>Cùng cơ chế với {@code WorkOrderFeedbackServiceImpl#resolveCustomerId}:
     * đọc claim {@code userId} trong token rồi đổi sang customerId qua
     * customer-vehicle-service.
     */
    private UUID resolveCustomerId(Jwt jwt) {
        if (jwt == null) {
            throw new ApiException(ErrorCode.UNAUTHENTICATED);
        }
        Object rawClaim = jwt.getClaims().get("userId");
        if (!(rawClaim instanceof String rawUserId) || rawUserId.isBlank()) {
            throw new ApiException(ErrorCode.UNAUTHENTICATED);
        }
        UUID userId;
        try {
            userId = UUID.fromString(rawUserId);
        } catch (IllegalArgumentException exception) {
            throw new ApiException(ErrorCode.UNAUTHENTICATED);
        }
        return integrationService.getCustomerByUserId(userId).customerId();
    }
}