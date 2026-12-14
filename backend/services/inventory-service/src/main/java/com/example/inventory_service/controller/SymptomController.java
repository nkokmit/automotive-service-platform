package com.example.inventory_service.controller;

import com.example.inventory_service.common.ApiResponse;
import com.example.inventory_service.dto.response.SymptomResponse;
import com.example.inventory_service.dto.response.SymptomSuggestedServiceResponse;
import com.example.inventory_service.service.SymptomSuggestionService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/symptoms")
@RequiredArgsConstructor
@Tag(name = "Triệu chứng & Gợi ý dịch vụ", description = "Danh mục triệu chứng và đề xuất dịch vụ tham khảo theo dòng xe")
public class SymptomController {

    private final SymptomSuggestionService symptomSuggestionService;

    @GetMapping
    @PreAuthorize("permitAll()")
    @Operation(summary = "Danh sách triệu chứng xe",
            description = "Công khai - khách hàng và tư vấn viên có thể chọn nhanh triệu chứng để xem dịch vụ gợi ý.")
    public ApiResponse<List<SymptomResponse>> listSymptoms(
            @RequestParam(required = false) String keyword
    ) {
        return ApiResponse.success(symptomSuggestionService.listSymptoms(keyword));
    }

    @GetMapping("/suggest-services")
    @PreAuthorize("permitAll()")
    @Operation(summary = "Đề xuất dịch vụ tham khảo theo triệu chứng & dòng xe",
            description = "Trả về các dịch vụ gợi ý (RECOMMENDED / OPTIONAL) kèm giá tham khảo DB theo hãng/dòng xe.")
    public ApiResponse<List<SymptomSuggestedServiceResponse>> suggestServices(
            @RequestParam(required = false) List<UUID> symptomIds,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String brand,
            @RequestParam(required = false) String model
    ) {
        return ApiResponse.success(
                symptomSuggestionService.suggestServices(symptomIds, keyword, brand, model)
        );
    }
}
