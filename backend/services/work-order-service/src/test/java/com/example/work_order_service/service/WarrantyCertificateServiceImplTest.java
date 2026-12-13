package com.example.work_order_service.service;

import com.example.work_order_service.entity.WarrantyCertificate;
import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.entity.WorkOrderServiceLine;
import com.example.work_order_service.enums.WarrantyStatus;
import com.example.work_order_service.enums.WorkOrderStatus;
import com.example.work_order_service.exception.ApiException;
import com.example.work_order_service.exception.ErrorCode;
import com.example.work_order_service.integration.WorkOrderIntegrationService;
import com.example.work_order_service.integration.contract.CustomerIdentityContract;
import com.example.work_order_service.integration.contract.CustomerSummaryContract;
import com.example.work_order_service.integration.contract.VehicleSummaryContract;
import com.example.work_order_service.repository.WarrantyCertificateRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.oauth2.jwt.Jwt;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class WarrantyCertificateServiceImplTest {

    private static final UUID USER_ID = UUID.randomUUID();
    private static final UUID CUSTOMER_ID = UUID.randomUUID();
    private static final UUID VEHICLE_ID = UUID.randomUUID();
    private static final UUID SERVICE_ID = UUID.randomUUID();
    private static final UUID WORK_ORDER_ID = UUID.randomUUID();

    @Mock
    private WarrantyCertificateRepository warrantyRepository;
    @Mock
    private WorkOrderIntegrationService integrationService;

    private WarrantyCertificateServiceImpl service;

    @BeforeEach
    void setUp() {
        service = new WarrantyCertificateServiceImpl(warrantyRepository, integrationService);
        lenient().when(integrationService.getCustomerByUserId(USER_ID))
                .thenReturn(new CustomerIdentityContract(CUSTOMER_ID, true));
    }

    @Test
    void issuesOneCertificatePerWarrantedCompletedServiceLine() {
        WorkOrder workOrder = workOrder();
        WorkOrderServiceLine warranted = serviceLine(6);
        WorkOrderServiceLine notWarranted = serviceLine(0);

        when(warrantyRepository.existsByServiceLineId(any())).thenReturn(false);

        int created = service.issueCertificates(workOrder, List.of(warranted, notWarranted));

        assertEquals(1, created);
        ArgumentCaptor<WarrantyCertificate> captor =
                ArgumentCaptor.forClass(WarrantyCertificate.class);
        verify(warrantyRepository, times(1)).saveAndFlush(captor.capture());

        WarrantyCertificate certificate = captor.getValue();
        assertEquals(warranted.getId(), certificate.getServiceLineId());
        assertEquals(CUSTOMER_ID, certificate.getCustomerId());
        assertEquals(VEHICLE_ID, certificate.getVehicleId());
        assertEquals(SERVICE_ID, certificate.getServiceId());
        assertEquals("Thay má phanh", certificate.getServiceName());
        assertEquals("WO-20260101-0001", certificate.getWorkOrderCode());
        assertEquals(6, certificate.getWarrantyMonths());
        // Hạn = thời điểm cấp + số tháng bảo hành.
        assertEquals(6, monthsBetween(certificate.getIssuedAt(), certificate.getExpiresAt()));
    }

    @Test
    void skipsServiceLineWithoutWarranty() {
        int created = service.issueCertificates(workOrder(), List.of(serviceLine(0)));

        assertEquals(0, created);
        verify(warrantyRepository, never()).saveAndFlush(any());
    }

    @Test
    void skipsServiceLineThatAlreadyHasCertificate() {
        when(warrantyRepository.existsByServiceLineId(any())).thenReturn(true);

        int created = service.issueCertificates(workOrder(), List.of(serviceLine(3)));

        assertEquals(0, created);
        verify(warrantyRepository, never()).saveAndFlush(any());
    }

    @Test
    void returnsEmptyResultWhenThereIsNoCompletedServiceLine() {
        int created = service.issueCertificates(workOrder(), List.of());

        assertEquals(0, created);
        verify(warrantyRepository, never()).saveAndFlush(any());
    }


    @Test
    void myCertificatesUseCustomerResolvedFromJwt() {
        PageRequest pageable = PageRequest.of(0, 20);
        when(warrantyRepository.findByCustomerIdOrderByIssuedAtDesc(CUSTOMER_ID, pageable))
                .thenReturn(new PageImpl<>(List.of(certificate(Instant.now().plus(30, ChronoUnit.DAYS))),
                        pageable, 1));

        var result = service.getMyCertificates(jwt(), 0, 20);

        assertThat(result.items()).hasSize(1);
        assertThat(result.items().getFirst().status()).isEqualTo("ACTIVE");
        verify(warrantyRepository).findByCustomerIdOrderByIssuedAtDesc(CUSTOMER_ID, pageable);
    }

    @Test
    void expiredCertificateIsReportedAsExpired() {
        PageRequest pageable = PageRequest.of(0, 20);
        WarrantyCertificate expired = certificate(Instant.now().minus(1, ChronoUnit.DAYS));
        when(warrantyRepository.findByCustomerIdOrderByIssuedAtDesc(CUSTOMER_ID, pageable))
                .thenReturn(new PageImpl<>(List.of(expired), pageable, 1));

        var result = service.getMyCertificates(jwt(), 0, 20);

        assertThat(result.items().getFirst().status()).isEqualTo("EXPIRED");
    }

    @Test
    void adminListEnrichesWithCustomerAndVehicleSummary() {
        PageRequest pageable = PageRequest.of(0, 20);
        when(warrantyRepository.searchActive(
                org.mockito.ArgumentMatchers.any(Instant.class),
                org.mockito.ArgumentMatchers.eq(pageable)))
                .thenReturn(new PageImpl<>(List.of(certificate(Instant.now())), pageable, 1));
        when(integrationService.getCustomersBatch(any()))
                .thenReturn(Map.of(CUSTOMER_ID, new CustomerSummaryContract(
                        CUSTOMER_ID, "Nguyễn Văn A", "0900000000", true)));
        when(integrationService.getVehiclesBatch(any()))
                .thenReturn(Map.of(VEHICLE_ID, new VehicleSummaryContract(
                        VEHICLE_ID, "30A-12345", "Toyota", "Vios", true)));

        var result = service.listAll(WarrantyStatus.ACTIVE, 0, 20);

        assertThat(result.items().getFirst().licensePlate()).isEqualTo("30A-12345");
        assertThat(result.items().getFirst().customerName()).isEqualTo("Nguyễn Văn A");
        assertThat(result.items().getFirst().customerPhone()).isEqualTo("0900000000");
    }

    @Test
    void rejectsInvalidPaging() {
        assertEquals(ErrorCode.INVALID_REQUEST,
                assertThrows(ApiException.class, () -> service.listAll(null, -1, 20)).getErrorCode());
        assertEquals(ErrorCode.INVALID_REQUEST,
                assertThrows(ApiException.class, () -> service.listAll(null, 0, 0)).getErrorCode());
    }

    @Test
    void rejectsRequestWithoutValidJwt() {
        assertEquals(ErrorCode.UNAUTHENTICATED,
                assertThrows(ApiException.class,
                        () -> service.getMyCertificates(null, 0, 20)).getErrorCode());
    }

    private WorkOrder workOrder() {
        return WorkOrder.builder()
                .id(WORK_ORDER_ID)
                .code("WO-20260101-0001")
                .customerId(CUSTOMER_ID)
                .vehicleId(VEHICLE_ID)
                .status(WorkOrderStatus.IN_PROGRESS)
                .build();
    }

    private WorkOrderServiceLine serviceLine(int warrantyMonths) {
        return WorkOrderServiceLine.builder()
                .id(UUID.randomUUID())
                .serviceId(SERVICE_ID)
                .snapshotName("Thay má phanh")
                .warrantyMonths(warrantyMonths)
                .build();
    }

    private WarrantyCertificate certificate(Instant expiresAt) {
        return WarrantyCertificate.builder()
                .id(UUID.randomUUID())
                .workOrder(workOrder())
                .serviceLineId(UUID.randomUUID())
                .customerId(CUSTOMER_ID)
                .vehicleId(VEHICLE_ID)
                .serviceId(SERVICE_ID)
                .serviceName("Thay má phanh")
                .workOrderCode("WO-20260101-0001")
                .warrantyMonths(6)
                .issuedAt(Instant.now())
                .expiresAt(expiresAt)
                .build();
    }

    /**
     * Số tháng nguyên giữa hai mốc thời gian.
     *
     * <p>{@link ChronoUnit#MONTHS#between} không hỗ trợ {@link Instant} (chỉ
     * hỗ trợ LocalDate/LocalDateTime), nên tính qua ZoneOffset UTC.
     */
    private long monthsBetween(Instant from, Instant to) {
        return ChronoUnit.MONTHS.between(
                from.atZone(ZoneOffset.UTC),
                to.atZone(ZoneOffset.UTC));
    }

    private Jwt jwt() {
        return Jwt.withTokenValue("token")
                .header("alg", "none")
                .claim("userId", USER_ID.toString())
                .build();
    }
}