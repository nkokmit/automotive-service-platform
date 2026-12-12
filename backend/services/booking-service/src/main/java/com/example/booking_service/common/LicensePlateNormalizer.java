package com.example.booking_service.common;

import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Quy ước chuẩn hoá biển số xe - bản rút gọn dùng trong booking-service.
 *
 * <p>Booking chỉ cần chuẩn hoá biển số (không quản lý hãng/dòng xe), nên tách
 * riêng thay vì phụ thuộc chéo sang customer-vehicle-service. Logic PHẢI khớp
 * với {@code VehicleDataNormalizer} bên customer-vehicle-service và
 * {@code frontend/src/utils/vehicleData.ts} - sửa một nơi thì sửa cả ba.
 *
 * <p>Quy ước: {@code 30A-12345} - chữ hoa, gạch nối duy nhất ngay sau series
 * (mã tỉnh + loại xe). Chấp nhận {@code 30a123.45}, {@code 30a 12345},
 * {@code 30A-123.45}, {@code 30A 123-45}, {@code 30A12345}.
 */
public final class LicensePlateNormalizer {

    /** Series + số hiệu khi người dùng không gõ dấu phân cách. */
    private static final Pattern COMPACT_PLATE =
            Pattern.compile("^(\\d{1,3}[A-Z]{1,2})(\\d+)$");

    /** Mảnh series hợp lệ: 1-3 số + 1-2 chữ cái + có thể 1 số. */
    private static final Pattern SERIES_TOKEN =
            Pattern.compile("^\\d{1,3}[A-Z]{1,2}\\d?$");

    private static final Pattern DIGITS_ONLY = Pattern.compile("^\\d+$");

    /** Ký tự phân cách giữa series và số hiệu (không gồm dấu chấm). */
    private static final Pattern SEPARATORS = Pattern.compile("[\\s\\-_/]+");

    private LicensePlateNormalizer() {
    }

    /**
     * Chuẩn hoá biển số xe về dạng {@code 30A-12345}.
     *
     * <p>Không khớp cấu trúc biển dân sự (ngoại giao, tạm) → chỉ uppercase và
     * gộp khoảng trắng, giữ nguyên dấu phân cách gốc. Không ném lỗi.
     *
     * @return chuỗi đã chuẩn hoá, hoặc {@code ""} nếu đầu vào rỗng
     */
    public static String normalize(String raw) {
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

    /** Bỏ hết ký tự phân cách và uppercase - dùng cho so khớp mềm khi tìm kiếm. */
    public static String toSearchKey(String raw) {
        if (raw == null) {
            return "";
        }
        return raw.replaceAll("[^0-9A-Za-z]", "").toUpperCase(Locale.ROOT);
    }
}
