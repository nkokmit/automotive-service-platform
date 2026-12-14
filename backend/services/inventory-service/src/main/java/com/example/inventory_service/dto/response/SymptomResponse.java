package com.example.inventory_service.dto.response;

import java.util.UUID;

public record SymptomResponse(
        UUID id,
        String code,
        String name,
        String keywords
) {
}
