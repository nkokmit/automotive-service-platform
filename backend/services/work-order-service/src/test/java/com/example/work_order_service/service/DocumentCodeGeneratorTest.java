package com.example.work_order_service.service;

import com.example.work_order_service.repository.DocumentCodeSequenceRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;

/**
 * Kiểm chứng quy luật sinh mã chứng từ.
 *
 * <p>Kỳ vọng: {@code WO-<yyyyMMdd>-<số thứ tự trong ngày>}, ví dụ
 * {@code WO-20261129-0001}. Mã phải ngắn, dễ đọc và đếm lại theo từng ngày.
 */
@ExtendWith(MockitoExtension.class)
class DocumentCodeGeneratorTest {

    private static final ZoneId GARAGE_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter DATE_PART = DateTimeFormatter.ofPattern("yyyyMMdd");

    @Mock
    private DocumentCodeSequenceRepository sequenceRepository;

    private DocumentCodeGenerator generator;

    @BeforeEach
    void setUp() {
        generator = new DocumentCodeGenerator(sequenceRepository);
    }

    private String today() {
        return LocalDate.now(GARAGE_ZONE).format(DATE_PART);
    }

    @Test
    void generatesWorkOrderCodeWithDateAndSequence() {
        when(sequenceRepository.findLastSequence("WO", today())).thenReturn(1L);

        String code = generator.nextWorkOrderCode();

        assertEquals("WO-" + today() + "-0001", code);
        assertTrue(code.matches("WO-\\d{8}-\\d{4}"));
    }

    @Test
    void generatesEstimateCodeWithDateAndSequence() {
        when(sequenceRepository.findLastSequence("EST", today())).thenReturn(42L);

        String code = generator.nextEstimateCode();

        assertEquals("EST-" + today() + "-0042", code);
    }

    @Test
    void padsSequenceToFourDigitsSoCodesSortLexicographically() {
        when(sequenceRepository.findLastSequence("WO", today())).thenReturn(7L);

        assertEquals("WO-" + today() + "-0007", generator.nextWorkOrderCode());
    }
}
