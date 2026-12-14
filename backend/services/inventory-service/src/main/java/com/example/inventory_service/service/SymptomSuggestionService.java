package com.example.inventory_service.service;

import com.example.inventory_service.dto.response.SymptomResponse;
import com.example.inventory_service.dto.response.SymptomSuggestedServiceResponse;

import java.util.List;
import java.util.UUID;

public interface SymptomSuggestionService {

    List<SymptomResponse> listSymptoms(String keyword);

    List<SymptomSuggestedServiceResponse> suggestServices(
            List<UUID> symptomIds,
            String keyword,
            String brand,
            String model
    );
}
