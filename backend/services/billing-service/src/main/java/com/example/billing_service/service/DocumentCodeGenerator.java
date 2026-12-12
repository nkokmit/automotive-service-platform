package com.example.billing_service.service;

import com.example.billing_service.repository.DocumentCodeSequenceRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

/**
 * Sinh mã chứng từ dạng ngắn, đọc được theo quy luật:
 *
 * <pre>
 *   Hóa đơn        : INV-20261129-0001
 *   Giao dịch      : PAY-20261129-0001
 * </pre>
 *
 * <p>Cấu trúc: {@code <TIỀN TỐ>-<yyyyMMdd>-<số thứ tự trong ngày>}. Số thứ tự
 * đếm lại theo từng ngày nên mã luôn ngắn, dễ đọc và dễ tra cứu (gõ
 * "INV-20261129" ra toàn bộ hóa đơn trong ngày).
 *
 * <p><b>Vì sao không dùng UUID?</b> UUID làm mã dài 40 ký tự, hiển thị rất xấu
 * trên hóa đơn in ra và khó tra cứu. Mã ngắn giúp nhân viên thu ngân đọc
 * trao đổi với khách ("hóa đơn INV-20261129-0001") mà vẫn đảm bảo duy nhất.
 *
 * <p><b>Cơ chế đảm bảo duy nhất:</b> số thứ tự được cấp từ bảng
 * {@code document_code_sequences} dưới khoá ghi dòng (SELECT ... FOR UPDATE),
 * nên hai request song song không thể nhận cùng một số. Ngoài ra cột `code`
 * có ràng buộc UNIQUE nên nếu vẫn xung đột, transaction sẽ rollback thay vì
 * ghi dữ liệu sai.
 */
@Service
@RequiredArgsConstructor
public class DocumentCodeGenerator {

    /** Múi giờ dùng để quy đổi "ngày" theo giờ xưởng. */
    private static final ZoneId GARAGE_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private static final DateTimeFormatter DATE_PART = DateTimeFormatter.ofPattern("yyyyMMdd");

    private static final String INVOICE_PREFIX = "INV";
    private static final String PAYMENT_PREFIX = "PAY";

    /** Số thứ tự tối đa trong một ngày - vượt thì mã dài hơn 1 ký tự. */
    private static final int MAX_DAILY_SEQUENCE = 999_999;

    private final DocumentCodeSequenceRepository sequenceRepository;

    /**
     * Sinh mã hóa đơn tiếp theo.
     *
     * @throws IllegalStateException khi đã vượt giới hạn số thứ tự trong ngày
     */
    @Transactional(propagation = Propagation.REQUIRED)
    public String nextInvoiceCode() {
        return nextCode(INVOICE_PREFIX);
    }

    /**
     * Sinh mã giao dịch thanh toán tiếp theo.
     *
     * @throws IllegalStateException khi đã vượt giới hạn số thứ tự trong ngày
     */
    @Transactional(propagation = Propagation.REQUIRED)
    public String nextPaymentCode() {
        return nextCode(PAYMENT_PREFIX);
    }

    /**
     * Cấp số thứ tự kế tiếp cho một loại chứng từ trong ngày hiện tại.
     *
     * <p>Bộ đếm được tăng bằng một câu lệnh nguyên tử
     * ({@code INSERT ... ON DUPLICATE KEY UPDATE}) nên hai request song song
     * không thể nhận cùng một số thứ tự.
     */
    private String nextCode(String prefix) {
        String datePart = LocalDate.now(GARAGE_ZONE).format(DATE_PART);

        sequenceRepository.incrementSequence(prefix, datePart);
        Long sequence = sequenceRepository.findLastSequence(prefix, datePart);
        if (sequence == null) {
            throw new IllegalStateException("Không đọc được số thứ tự sinh mã cho " + prefix);
        }
        if (sequence > MAX_DAILY_SEQUENCE) {
            throw new IllegalStateException(
                    "Đã vượt giới hạn " + MAX_DAILY_SEQUENCE + " chứng tư trong ngày " + datePart);
        }

        return "%s-%s-%04d".formatted(prefix, datePart, sequence);
    }
}
