package com.example.customer_vehicle_service.common;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Khoá hành vi của {@link VehicleDataNormalizer}.
 *
 * <p>Các case ở đây PHẢI trùng với test của
 * {@code frontend/src/utils/vehicleData.ts} - hai bên là một cặp, lệch nhau là
 * dữ liệu lưu từ web và dữ liệu chuẩn hoá ở server sẽ khác nhau.
 */
class VehicleDataNormalizerTest {

    @ParameterizedTest(name = "{0} → {1}")
    @CsvSource({
            // Mọi kiểu gõ của cùng một biển đều về một dạng.
            "30a123.45,   30A-12345",
            "30a 12345,   30A-12345",
            "30A-123.45,  30A-12345",
            "30A 123-45,  30A-12345",
            "30A12345,    30A-12345",
            "30a-12345,   30A-12345",
            "51h-123.45,  51H-12345",
            "80A-012.34,  80A-01234",
            // Biển 4 số và series 2 chữ cái vẫn giữ nguyên cấu trúc.
            "29A1-12345,  29A1-12345",
            "51LD-123.45, 51LD-12345",
            // Không khớp biển dân sự → uppercase + gộp khoảng trắng, giữ dấu gốc.
            "T60-1234,    T60-1234",
            "abc,         ABC",
    })
    void normalizeLicensePlate_collapsesAllInputShapesToOneCanonicalForm(
            String raw, String expected) {
        assertThat(VehicleDataNormalizer.normalizeLicensePlate(raw)).isEqualTo(expected);
    }

    @Test
    void normalizeLicensePlate_returnsEmptyForBlankInput() {
        assertThat(VehicleDataNormalizer.normalizeLicensePlate(null)).isEmpty();
        assertThat(VehicleDataNormalizer.normalizeLicensePlate("")).isEmpty();
        assertThat(VehicleDataNormalizer.normalizeLicensePlate("   ")).isEmpty();
        assertThat(VehicleDataNormalizer.normalizeLicensePlate("---")).isEmpty();
    }

    @Test
    void isCanonicalLicensePlate_acceptsOnlyCanonicalForm() {
        assertThat(VehicleDataNormalizer.isCanonicalLicensePlate("30A-12345")).isTrue();
        assertThat(VehicleDataNormalizer.isCanonicalLicensePlate("29A1-12345")).isTrue();
        assertThat(VehicleDataNormalizer.isCanonicalLicensePlate("30A12345")).isFalse();
        assertThat(VehicleDataNormalizer.isCanonicalLicensePlate("30a-12345")).isFalse();
        assertThat(VehicleDataNormalizer.isCanonicalLicensePlate(null)).isFalse();
    }

    @ParameterizedTest(name = "{0} → {1}")
    @CsvSource({
            "toyota,            Toyota",
            "TOYOTA,            Toyota",
            "toyota camry,      Toyota Camry",
            "vios 1.5g,         Vios 1.5G",
            "VIOS 1.5G,         Vios 1.5G",
            "mercedes-benz,     Mercedes-Benz",
            "bmw,               BMW",
            "BMW x5,            BMW X5",
            "mazda cx-5,        Mazda CX-5",
            "land rover,        Land Rover",
            "kia morning 1.25 at, Kia Morning 1.25 AT",
            "VinFast VF8,       VinFast VF8",
            "hyundai santafe,   Hyundai Santafe",
    })
    void normalizeVehicleName_appliesTitleCaseAndPreservesCodes(
            String raw, String expected) {
        assertThat(VehicleDataNormalizer.normalizeVehicleName(raw)).isEqualTo(expected);
    }

    @Test
    void normalizeVehicleName_collapsesInnerWhitespace() {
        assertThat(VehicleDataNormalizer.normalizeVehicleName("  honda   city  "))
                .isEqualTo("Honda City");
        assertThat(VehicleDataNormalizer.normalizeVehicleName(null)).isEmpty();
        assertThat(VehicleDataNormalizer.normalizeVehicleName("  ")).isEmpty();
    }

    @Test
    void normalizeVin_stripsWhitespaceAndUppercases() {
        assertThat(VehicleDataNormalizer.normalizeVin(" 1hgcm 82633a004352 "))
                .isEqualTo("1HGCM82633A004352");
        assertThat(VehicleDataNormalizer.normalizeVin(null)).isEmpty();
    }
}
