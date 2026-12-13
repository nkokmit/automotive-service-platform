package com.example.inventory_service.controller;

import com.example.inventory_service.common.ApiResponse;
import com.example.inventory_service.dto.response.InternalServiceBomResponse;
import com.example.inventory_service.dto.response.InternalServiceCatalogBatchResponse;
import com.example.inventory_service.dto.response.InternalServiceCatalogResponse;
import com.example.inventory_service.dto.response.InternalPartCatalogResponse;
import com.example.inventory_service.dto.response.ServiceQuoteResponse;
import com.example.inventory_service.dto.response.ServiceResponse;
import com.example.inventory_service.service.PartService;
import com.example.inventory_service.service.ServiceCatalogService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * API chỉ dành cho service-to-service (token dịch vụ). Không được route qua api-gateway.
 */
@RestController
@RequestMapping("/internal")
@RequiredArgsConstructor
public class InternalServiceCatalogController {

    private final ServiceCatalogService serviceCatalogService;
    private final PartService partService;

    @GetMapping("/services/{serviceId}")
    @PreAuthorize("hasAuthority('INTERNAL_SERVICE_CATALOG_READ')")
    public ApiResponse<InternalServiceCatalogResponse> getService(@PathVariable UUID serviceId) {
        ServiceResponse service = serviceCatalogService.getServiceById(serviceId);
        return ApiResponse.success(new InternalServiceCatalogResponse(
                service.id(), service.name(), service.durationMinutes(),
                service.requiredTechs(), service.baseLaborPrice(),
                service.warrantyMonths(), service.isActive()));
    }

    @GetMapping("/services/{serviceId}/bom")
    @PreAuthorize("hasAuthority('INTERNAL_SERVICE_CATALOG_READ')")
    public ApiResponse<List<InternalServiceBomResponse>> getServiceBom(@PathVariable UUID serviceId) {
        return ApiResponse.success(serviceCatalogService.getInternalBom(serviceId));
    }

    @GetMapping("/services/{serviceId}/quote")
    @PreAuthorize("hasAuthority('INTERNAL_SERVICE_CATALOG_READ')")
    public ApiResponse<ServiceQuoteResponse> getServiceQuote(
            @PathVariable UUID serviceId,
            @RequestParam(required = false) String brand,
            @RequestParam(required = false) String model) {
        return ApiResponse.success(serviceCatalogService.getQuote(serviceId, brand, model));
    }

    @GetMapping("/parts/{partId}")
    @PreAuthorize("hasAuthority('INTERNAL_PART_CATALOG_READ')")
    public ApiResponse<InternalPartCatalogResponse> getPart(@PathVariable UUID partId) {
        var part = partService.getPartById(partId);
        return ApiResponse.success(new InternalPartCatalogResponse(
                part.id(), part.sku(), part.name(), part.unit(), part.sellingPrice(), part.isActive()));
    }

    /**
     * Lấy danh mục dịch vụ + nhóm dịch vụ cho NHIỀU dịch vụ trong một lần gọi.
     *
     * <p>Phục vụ báo cáo doanh thu theo nhóm dịch vụ của {@code billing-service} -
     * gọi từng dịch vụ sẽ tạo N+1 request liên service.
     */
    @GetMapping("/services/catalog/batch")
    @PreAuthorize("hasAuthority('INTERNAL_SERVICE_CATALOG_READ')")
    public ApiResponse<List<InternalServiceCatalogBatchResponse>> getServiceCatalogBatch(
            @RequestParam List<UUID> ids) {
        return ApiResponse.success(serviceCatalogService.getInternalCatalogBatch(ids));
    }
}
