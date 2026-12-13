package com.example.work_order_service.dto.request;

import com.example.work_order_service.enums.EstimateType;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class EstimateNoteRequestValidationTest {

    @Test
    void acceptsOptionalAndMaximumLengthNotes() {
        try (ValidatorFactory factory = Validation.buildDefaultValidatorFactory()) {
            var validator = factory.getValidator();
            for (String note : new String[]{null, "", "Má phanh mòn.\nCần thay má phanh.", "a".repeat(5000)}) {
                assertThat(validator.validate(new CreateEstimateRequest(EstimateType.INITIAL, note))).isEmpty();
                assertThat(validator.validate(new UpdateEstimateNoteRequest(note))).isEmpty();
            }
        }
    }

    @Test
    void rejectsOversizedNotesAndMissingEstimateType() {
        try (ValidatorFactory factory = Validation.buildDefaultValidatorFactory()) {
            var validator = factory.getValidator();
            assertThat(validator.validate(new CreateEstimateRequest(EstimateType.INITIAL, "a".repeat(5001))))
                    .extracting(violation -> violation.getPropertyPath().toString()).containsExactly("note");
            assertThat(validator.validate(new UpdateEstimateNoteRequest("a".repeat(5001))))
                    .extracting(violation -> violation.getPropertyPath().toString()).containsExactly("note");
            assertThat(validator.validate(new CreateEstimateRequest(null, "Ghi chú")))
                    .extracting(violation -> violation.getPropertyPath().toString()).containsExactly("type");
        }
    }
}