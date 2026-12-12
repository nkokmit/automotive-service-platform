package com.example.customer_vehicle_service.service;

import com.example.customer_vehicle_service.common.VehicleDataNormalizer;
import com.example.customer_vehicle_service.dto.request.VehicleCreateRequest;
import com.example.customer_vehicle_service.dto.request.VehicleUpdateRequest;
import com.example.customer_vehicle_service.dto.response.PageResponse;
import com.example.customer_vehicle_service.dto.response.VehicleResponse;
import com.example.customer_vehicle_service.dto.response.VehicleSummaryResponse;
import com.example.customer_vehicle_service.entity.Vehicle;
import com.example.customer_vehicle_service.exception.VehicleNotFoundException;
import com.example.customer_vehicle_service.exception.VehicleVinAlreadyExistsException;
import com.example.customer_vehicle_service.mapper.VehicleMapper;
import com.example.customer_vehicle_service.repository.VehicleRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

/**
 * Triển khai nghiệp vụ hồ sơ xe (PLAN.md bước 4).
 *
 * <p>Chiều ghi không dùng MapStruct: entity {@link Vehicle} có {@code @Builder} cùng
 * {@code @PrePersist}/{@code @PreUpdate} tự quản lý {@code created_at}/{@code updated_at},
 * nên gán từng field rõ ràng dễ kiểm soát hơn so với mapping hàng loạt.
 *
 * <p>Cố ý KHÔNG inject {@code CustomerRepository}: xe không còn quan hệ với khách
 * hàng nào ({@code V3__decouple_customer_from_vehicle.sql}), nên service này không
 * cần tới khách hàng. Liên kết khách hàng với xe được ghi ở tầng lịch sử bảo dưỡng
 * ({@code ServiceHistoryServiceImpl}).
 */
@Service
@RequiredArgsConstructor
@Slf4j
@Transactional
public class VehicleServiceImpl implements VehicleService {

    private final VehicleRepository vehicleRepository;
    private final VehicleMapper vehicleMapper;

    @Override
    @Transactional(readOnly = true)
    public PageResponse<VehicleResponse> getVehicles(String licensePlate,
                                                      String keyword, Boolean isActive,
                                                      Pageable pageable) {
        log.debug("Tìm kiếm xe: licensePlate={}, keyword={}, isActive={}",
                licensePlate, keyword, isActive);

        Page<Vehicle> page = vehicleRepository.search(
                normalizeLicensePlate(licensePlate),
                normalizeKeyword(keyword),
                isActive,
                pageable);
        return PageResponse.from(page, vehicleMapper::toVehicleResponse);
    }

    @Override
    @Transactional(readOnly = true)
    public VehicleResponse getVehicleById(UUID id) {
        // findById chịu @SQLRestriction nên xe đã xoá mềm không lấy được.
        Vehicle vehicle = vehicleRepository.findById(id)
                .orElseThrow(() -> new VehicleNotFoundException("Không tìm thấy xe với id: " + id));
        return vehicleMapper.toVehicleResponse(vehicle);
    }

    @Override
    @Transactional(readOnly = true)
    public List<VehicleSummaryResponse> getVehicleSummaries(Collection<UUID> ids) {
        if (ids == null || ids.isEmpty()) {
            return List.of();
        }
        return vehicleRepository.findAllByIdIn(ids).stream()
                .map(vehicle -> new VehicleSummaryResponse(
                        vehicle.getId(),
                        vehicle.getLicensePlate(),
                        vehicle.getMake(),
                        vehicle.getModel(),
                        vehicle.getIsActive()))
                .toList();
    }

    @Override
    public VehicleResponse createVehicle(VehicleCreateRequest request) {
        String vin = normalizeVin(request.vin());
        if (vin != null) {
            requireVinAvailable(vin);
        }

        Vehicle vehicle = Vehicle.builder()
                .licensePlate(normalizeLicensePlate(request.licensePlate()))
                .vin(vin)
                .make(normalizeVehicleName(request.make()))
                .model(normalizeVehicleName(request.model()))
                .modelYear(request.modelYear())
                .trim(request.trim())
                .color(request.color())
                .fuelType(request.fuelType())
                .transmission(request.transmission())
                .odometerKm(request.odometerKm())
                .notes(request.notes())
                // Tôn trọng trạng thái client gửi; mặc định TRUE khi bỏ qua.
                .isActive(request.isActive() == null ? Boolean.TRUE : request.isActive())
                .build();

        Vehicle saved = vehicleRepository.save(vehicle);
        log.info("Đã tạo xe mới: biển số={}", saved.getLicensePlate());
        return vehicleMapper.toVehicleResponse(saved);
    }

    @Override
    public VehicleResponse updateVehicle(UUID id, VehicleUpdateRequest request) {
        Vehicle vehicle = vehicleRepository.findById(id)
                .orElseThrow(() -> new VehicleNotFoundException("Không tìm thấy xe với id: " + id));

        // --- VIN ---
        // So sánh trước với giá trị hiện tại để giữ nguyên VIN không tốn query exists.
        String vin = normalizeVin(request.vin());
        if (vin != null && !vin.equals(vehicle.getVin())) {
            requireVinAvailable(vin);
            vehicle.setVin(vin);
        }

        // --- Các field còn lại: chỉ ghi đè khi client gửi giá trị ---
        if (request.licensePlate() != null) {
            vehicle.setLicensePlate(normalizeLicensePlate(request.licensePlate()));
        }
        if (request.make() != null) {
            vehicle.setMake(normalizeVehicleName(request.make()));
        }
        if (request.model() != null) {
            vehicle.setModel(normalizeVehicleName(request.model()));
        }
        if (request.modelYear() != null) {
            vehicle.setModelYear(request.modelYear());
        }
        if (request.trim() != null) {
            vehicle.setTrim(request.trim());
        }
        if (request.color() != null) {
            vehicle.setColor(request.color());
        }
        if (request.fuelType() != null) {
            vehicle.setFuelType(request.fuelType());
        }
        if (request.transmission() != null) {
            vehicle.setTransmission(request.transmission());
        }
        if (request.odometerKm() != null) {
            vehicle.setOdometerKm(request.odometerKm());
        }
        if (request.notes() != null) {
            vehicle.setNotes(request.notes());
        }
        if (request.isActive() != null) {
            vehicle.setIsActive(request.isActive());
        }

        Vehicle saved = vehicleRepository.save(vehicle);
        log.info("Đã cập nhật xe: {}", saved.getId());
        return vehicleMapper.toVehicleResponse(saved);
    }
    @Override
    public void deleteVehicle(UUID id) {
        // Dùng native query để bypass @SQLRestriction - idempotent nếu đã xoá trước đó.
        // `id.toString()` vì native query bind UUID thành binary 16 byte, không khớp cột varchar(36).
        Vehicle vehicle = vehicleRepository.findByIdRaw(id.toString())
                .orElseThrow(() -> new VehicleNotFoundException("Không tìm thấy xe với id: " + id));

        if (vehicle.getDeletedAt() != null) {
            log.info("Xe {} đã được xoá trước đó - bỏ qua (idempotent)", id);
            return;
        }

        // Không xoá cứng: giữ lại xe và cả vehicle_service_history để tra được
        // lịch sử bảo dưỡng của xe đã ngừng lưu hành (PLAN.md bước 4).
        vehicle.setDeletedAt(Instant.now());
        vehicle.setIsActive(Boolean.FALSE);
        vehicleRepository.save(vehicle);
        log.info("Đã soft delete xe: {}", id);
    }
    // ===== Helpers =====

    /**
     * Chặn VIN trùng kể cả với xe đã xoá mềm, khớp với uk_vehicles_vin.
     * Update chỉ gọi khi VIN thay đổi nên không thể trùng với chính xe đang sửa.
     */
    private void requireVinAvailable(String vin) {
        if (vehicleRepository.countByVinIncludingDeleted(vin) > 0) {
            throw new VehicleVinAlreadyExistsException(
                    "VIN đã tồn tại: " + vin
            );
        }
    }

    /**
     * Chuẩn hoá biển số theo quy ước chung ({@code 30A-12345}).
     *
     * <p>Uỷ quyền cho {@link VehicleDataNormalizer} để backend và frontend ra
     * cùng kết quả: gõ {@code 30a123.45}, {@code 30a 12345} hay
     * {@code 30A-123.45} đều lưu thành {@code 30A-12345}. Nhờ vậy hai hồ sơ
     * của cùng một xe không còn bị tách thành 2 bản ghi do khác định dạng.
     *
     * <p>Biển không khớp cấu trúc dân sự (ngoại giao, tạm) vẫn được giữ lại -
     * normalizer chỉ uppercase, không ném lỗi.
     */
    private String normalizeLicensePlate(String licensePlate) {
        if (licensePlate == null || licensePlate.isBlank()) {
            return null;
        }
        return VehicleDataNormalizer.normalizeLicensePlate(licensePlate);
    }

    /**
     * Chuẩn hoá hãng xe / dòng xe về Title Case ({@code toyota} → {@code Toyota}).
     *
     * <p>Trước đây chỉ {@code trim()} nên "Toyota", "toyota", "TOYOTA" là ba giá
     * trị khác nhau - bộ lọc và tìm kiếm theo hãng bị sót.
     */
    private String normalizeVehicleName(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return VehicleDataNormalizer.normalizeVehicleName(value);
    }

    /**
     * Chuẩn hoá VIN: bỏ mọi khoảng trắng và đưa về chữ hoa. Chuẩn hoá trước khi so
     * khớp là cần thiết vì nếu để nguyên {@code "ABC..."} với {@code "abc..."} thì
     * check ở service có thể bỏ sót và va lỗi constraint ở DB.
     */
    private String normalizeVin(String vin) {
        if (vin == null || vin.isBlank()) {
            return null;
        }
        return VehicleDataNormalizer.normalizeVin(vin);
    }

    /**
     * Chuẩn hoá từ khoá tìm kiếm về {@code null} khi rỗng để query bỏ qua điều kiện
     * lọc thay vì so khớp {@code LIKE '%%'}.
     */
    private String normalizeKeyword(String keyword) {
        if (keyword == null || keyword.isBlank()) {
            return null;
        }
        return keyword.trim();
    }
}