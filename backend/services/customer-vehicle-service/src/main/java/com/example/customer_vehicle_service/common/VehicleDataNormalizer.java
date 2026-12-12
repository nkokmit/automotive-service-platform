package com.example.customer_vehicle_service.common;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Quy ước chung cho dữ liệu xe: biển số, hãng xe, dòng xe, VIN.
 *
 * <p>Bản frontend tương ứng: {@code frontend/src/utils/vehicleData.ts}. Hai bên
 * PHẢI cho ra cùng kết quả - sửa một bên thì sửa cả hai.
 *
 * <p>Quy ước:
 *
 * <ul>
 *   <li><b>Biển số</b> → {@code 30A-12345}: chữ hoa, gạch nối duy nhất ngay sau
 *       series (mã tỉnh + loại xe). Chấp nhận mọi kiểu gõ: {@code 30a123.45},
 *       {@code 30a 12345}, {@code 30A-123.45}, {@code 30A 123-45},
 *       {@code 30A12345}.</li>
 *   <li><b>Hãng / dòng xe</b> → Title Case: {@code Toyota}, {@code Vios 1.5G},
 *       {@code Mercedes-Benz}, {@code Mazda CX-5}.</li>
 *   <li><b>Không khớp quy ước</b> (biển ngoại giao, biển tạm) → chuẩn hoá được
 *       bao nhiêu thì làm bấy nhiêu, KHÔNG ném lỗi.</li>
 * </ul>
 */
public final class VehicleDataNormalizer {

    /** Tên riêng cần giữ đúng chữ hoa nội bộ, key là dạng lowercase. */
    private static final Map<String, String> BRAND_CASING = Map.ofEntries(
            Map.entry("bmw", "BMW"),
            Map.entry("gmc", "GMC"),
            Map.entry("mg", "MG"),
            Map.entry("vinfast", "VinFast"),
            Map.entry("mercedes-benz", "Mercedes-Benz"),
            Map.entry("land rover", "Land Rover"),
            Map.entry("rolls-royce", "Rolls-Royce"),
            Map.entry("aston martin", "Aston Martin"),
            Map.entry("alfa romeo", "Alfa Romeo")
    );

    /** Từ viết tắt toàn chữ cái - giữ nguyên chữ hoa ở mọi vị trí. */
    private static final Set<String> ABBREVIATIONS = Set.of(
            "suv", "mpv", "at", "mt", "cvt", "abs", "esp",
            "awd", "fwd", "rwd", "gt", "amg", "ev", "phev", "hev", "vin"
    );

    /** Series + số hiệu khi người dùng không gõ dấu phân cách. */
    private static final Pattern COMPACT_PLATE =
            Pattern.compile("^(\\d{1,3}[A-Z]{1,2})(\\d+)$");

    /** Mảnh series hợp lệ: 1-3 số + 1-2 chữ cái + có thể 1 số. */
    private static final Pattern SERIES_TOKEN =
            Pattern.compile("^\\d{1,3}[A-Z]{1,2}\\d?$");

    private static final Pattern DIGITS_ONLY = Pattern.compile("^\\d+$");

    /** Ký tự phân cách giữa series và số hiệu (không gồm dấu chấm). */
    private static final Pattern SEPARATORS = Pattern.compile("[\\s\\-_/]+");

    private VehicleDataNormalizer() {
    }

    /**
     * Chuẩn hoá biển số xe về dạng {@code 30A-12345}.
     *
     * <p>Quy tắc:
     * <ol>
     *   <li>Uppercase, bỏ dấu chấm (phân cách hàng nghìn trong số hiệu:
     *       {@code 123.45}).</li>
     *   <li>Tách theo khoảng trắng / {@code -} / {@code _} / {@code /}.</li>
     *   <li>Mảnh đầu khớp series và các mảnh còn lại toàn chữ số → ghép lại
     *       bằng một dấu gạch nối.</li>
     *   <li>Không có dấu phân cách → tách bằng regex trên cả chuỗi.</li>
     *   <li>Không khớp biển dân sự → giữ nguyên hình thức gốc đã uppercase.</li>
     * </ol>
     *
     * @return chuỗi đã chuẩn hoá, hoặc {@code ""} nếu đầu vào rỗng
     */
    public static String normalizeLicensePlate(String raw) {
        if (raw == null) {
            return "";
        }
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) {
            return "";
        }

        String upper = trimmed.toUpperCase(Locale.ROOT);
        // Dấu chấm nằm BÊN TRONG số hiệu ("123.45"), không phải ranh giới series.
        String withoutDots = upper.replace(".", "");

        List<String> tokens = SEPARATORS.splitAsStream(withoutDots)
                .filter(token -> !token.isEmpty())
                .toList();

        if (tokens.isEmpty()) {
            return "";
        }

        // 1) Có dấu phân cách: mảnh đầu là series.
        if (tokens.size() >= 2) {
            String series = tokens.get(0);
            String serial = String.join("", tokens.subList(1, tokens.size()));
            if (SERIES_TOKEN.matcher(series).matches()
                    && DIGITS_ONLY.matcher(serial).matches()) {
                return series + "-" + serial;
            }
        }

        // 2) Không có dấu phân cách: tách bằng regex.
        if (tokens.size() == 1) {
            Matcher matcher = COMPACT_PLATE.matcher(withoutDots);
            if (matcher.matches()) {
                return matcher.group(1) + "-" + matcher.group(2);
            }
        }

        // 3) Không khớp biển dân sự → giữ nguyên hình thức gốc đã uppercase.
        return upper.replaceAll("\\s+", " ");
    }

    /**
     * Kiểm tra chuỗi đã đúng quy ước biển số chưa ({@code 30A-12345}).
     *
     * <p>Dùng cho test và cảnh báo mềm - KHÔNG dùng để chặn request.
     */
    public static boolean isCanonicalLicensePlate(String value) {
        if (value == null) {
            return false;
        }
        return value.trim().matches("^\\d{1,3}[A-Z]{1,2}\\d?-\\d+$");
    }

    /**
     * Chuẩn hoá hãng xe / dòng xe về Title Case.
     *
     * <p>Ví dụ: {@code toyota} → {@code Toyota}, {@code vios 1.5g} →
     * {@code Vios 1.5G}, {@code mazda cx-5} → {@code Mazda CX-5},
     * {@code mercedes-benz} → {@code Mercedes-Benz}, {@code bmw} → {@code BMW}.
     */
    public static String normalizeVehicleName(String raw) {
        if (raw == null) {
            return "";
        }
        String trimmed = raw.trim().replaceAll("\\s+", " ");
        if (trimmed.isEmpty()) {
            return "";
        }

        // Cả cụm là tên riêng đặc biệt (VD "land rover") → trả đúng casing.
        String whole = BRAND_CASING.get(trimmed.toLowerCase(Locale.ROOT));
        if (whole != null) {
            return whole;
        }

        StringBuilder result = new StringBuilder(trimmed.length());
        String[] words = trimmed.split(" ");
        for (int i = 0; i < words.length; i++) {
            if (i > 0) {
                result.append(' ');
            }
            result.append(normalizeWord(words[i]));
        }
        return result.toString();
    }

    private static String normalizeWord(String word) {
        // Từ chứa chữ số là mã máy / mã dòng (1.5G, 2.0AT, CX-5, VF8) → giữ
        // nguyên số, chỉ uppercase phần chữ để không phá mã.
        if (word.matches(".*\\d.*")) {
            return word.toUpperCase(Locale.ROOT);
        }

        String known = BRAND_CASING.get(word.toLowerCase(Locale.ROOT));
        if (known != null) {
            return known;
        }

        String lower = word.toLowerCase(Locale.ROOT);
        if (ABBREVIATIONS.contains(lower)) {
            return word.toUpperCase(Locale.ROOT);
        }

        StringBuilder result = new StringBuilder(word.length());
        String[] segments = word.split("-", -1);
        for (int i = 0; i < segments.length; i++) {
            if (i > 0) {
                result.append('-');
            }
            result.append(normalizeSegment(segments[i]));
        }
        return result.toString();
    }

    private static String normalizeSegment(String segment) {
        if (segment.isEmpty()) {
            return segment;
        }
        String lower = segment.toLowerCase(Locale.ROOT);

        String known = BRAND_CASING.get(lower);
        if (known != null) {
            return known;
        }
        if (segment.matches(".*\\d.*")) {
            return segment.toUpperCase(Locale.ROOT);
        }
        if (ABBREVIATIONS.contains(lower)) {
            return segment.toUpperCase(Locale.ROOT);
        }
        return lower.substring(0, 1).toUpperCase(Locale.ROOT) + lower.substring(1);
    }

    /**
     * Chuẩn hoá VIN: bỏ khoảng trắng, uppercase. Không kiểm tra độ dài - việc
     * đó thuộc về validation ở request DTO.
     */
    public static String normalizeVin(String raw) {
        if (raw == null) {
            return "";
        }
        return raw.replaceAll("\\s", "").toUpperCase(Locale.ROOT);
    }
}
