package com.example.inventory_service.service;

import com.example.inventory_service.dto.response.ServiceQuoteResponse;
import com.example.inventory_service.dto.response.SymptomResponse;
import com.example.inventory_service.dto.response.SymptomSuggestedServiceResponse;
import com.example.inventory_service.entity.Service;
import com.example.inventory_service.entity.Symptom;
import com.example.inventory_service.entity.SymptomServiceSuggestion;
import com.example.inventory_service.repository.SymptomRepository;
import com.example.inventory_service.repository.SymptomServiceSuggestionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@org.springframework.stereotype.Service
@RequiredArgsConstructor
public class SymptomSuggestionServiceImpl implements SymptomSuggestionService {

    private final SymptomRepository symptomRepository;
    private final SymptomServiceSuggestionRepository suggestionRepository;
    private final ServiceCatalogService serviceCatalogService;

    @Override
    @Transactional(readOnly = true)
    public List<SymptomResponse> listSymptoms(String keyword) {
        List<Symptom> all = symptomRepository.findByIsActiveTrueOrderByNameAsc();
        String rawQuery = keyword == null ? "" : keyword.trim();
        return all.stream()
                .filter(s -> rawQuery.isEmpty() || matchesSymptom(s, rawQuery))
                .map(s -> new SymptomResponse(s.getId(), s.getCode(), s.getName(), s.getKeywords()))
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<SymptomSuggestedServiceResponse> suggestServices(
            List<UUID> symptomIds,
            String keyword,
            String brand,
            String model
    ) {
        Set<UUID> targetIds = new LinkedHashSet<>();
        if (symptomIds != null) {
            for (UUID id : symptomIds) {
                if (id != null) {
                    targetIds.add(id);
                }
            }
        }

        String rawQuery = keyword == null ? "" : keyword.trim();
        if (!rawQuery.isEmpty()) {
            List<Symptom> all = symptomRepository.findByIsActiveTrueOrderByNameAsc();
            for (Symptom s : all) {
                if (matchesSymptom(s, rawQuery)) {
                    targetIds.add(s.getId());
                }
            }
        }

        if (targetIds.isEmpty()) {
            return List.of();
        }

        List<SymptomServiceSuggestion> raw = suggestionRepository.findActiveBySymptomIds(targetIds);
        if (raw.isEmpty()) {
            return List.of();
        }

        // Gộp trùng theo serviceId: ưu tiên RECOMMENDED trước OPTIONAL, sau đó priority nhỏ hơn
        Map<UUID, SymptomServiceSuggestion> bestByService = new LinkedHashMap<>();
        for (SymptomServiceSuggestion sss : raw) {
            UUID svcId = sss.getService().getId();
            SymptomServiceSuggestion prev = bestByService.get(svcId);
            if (prev == null || isBetter(sss, prev)) {
                bestByService.put(svcId, sss);
            }
        }

        List<SymptomServiceSuggestion> ordered = new ArrayList<>(bestByService.values());
        ordered.sort(Comparator
                .comparingInt((SymptomServiceSuggestion s) -> "RECOMMENDED".equalsIgnoreCase(s.getSuggestionType()) ? 0 : 1)
                .thenComparingInt(s -> s.getPriority() == null ? 99 : s.getPriority())
                .thenComparing(s -> s.getService().getName()));

        List<SymptomSuggestedServiceResponse> results = new ArrayList<>(ordered.size());
        for (SymptomServiceSuggestion sss : ordered) {
            Service svc = sss.getService();
            BigDecimal price = svc.getBaseLaborPrice();
            Integer duration = svc.getDurationMinutes();
            String pricingSource = "BASE";

            try {
                ServiceQuoteResponse quote = serviceCatalogService.getQuote(svc.getId(), brand, model);
                if (quote != null) {
                    if (quote.unitPrice() != null) {
                        price = quote.unitPrice();
                    }
                    if (quote.durationMinutes() != null) {
                        duration = quote.durationMinutes();
                    }
                    if (quote.pricingSource() != null) {
                        pricingSource = quote.pricingSource();
                    }
                }
            } catch (Exception ignored) {
                // Fallback về giá công cơ sở nếu không tra được quote
            }

            results.add(new SymptomSuggestedServiceResponse(
                    svc.getId(),
                    svc.getCode(),
                    svc.getName(),
                    svc.getCategory() != null ? svc.getCategory().getName() : "Sửa chữa",
                    sss.getSuggestionType(),
                    sss.getPriority(),
                    sss.getReason(),
                    sss.getSymptom().getCode(),
                    sss.getSymptom().getName(),
                    price,
                    duration,
                    pricingSource
            ));
        }

        return results;
    }

    private boolean isBetter(SymptomServiceSuggestion candidate, SymptomServiceSuggestion existing) {
        int cRank = "RECOMMENDED".equalsIgnoreCase(candidate.getSuggestionType()) ? 0 : 1;
        int eRank = "RECOMMENDED".equalsIgnoreCase(existing.getSuggestionType()) ? 0 : 1;
        if (cRank != eRank) {
            return cRank < eRank;
        }
        int cPrio = candidate.getPriority() == null ? 99 : candidate.getPriority();
        int ePrio = existing.getPriority() == null ? 99 : existing.getPriority();
        return cPrio < ePrio;
    }

    private static final Set<String> SAFE_ASCII_SINGLE_WORDS = Set.of(
            "phanh", "acquy", "garanti", "obd", "abs", "pdr", "dent", "scratch", "bumper"
    );

    private static final Set<String> AMBIGUOUS_SINGLE_TONED_WORDS = Set.of(
            "cấn", "gò", "kính", "đèn", "nóng", "xóc", "nhớt", "côn", "gầm", "quẹt"
    );

    private boolean matchesSymptom(Symptom symptom, String rawQuery) {
        String tonedPadded = tokenizePadded(rawQuery, false);
        String asciiPadded = tokenizePadded(rawQuery, true);
        if (tonedPadded.isEmpty()) {
            return false;
        }

        String tonedName = tokenizePadded(symptom.getName(), false).trim();
        if (!tonedName.isEmpty() && tonedPadded.contains(" " + tonedName + " ")) {
            return true;
        }

        String normCode = tokenizePadded(symptom.getCode(), true).trim();
        if (!normCode.isEmpty() && asciiPadded.contains(" " + normCode + " ")) {
            return true;
        }

        String rawKeywords = symptom.getKeywords();
        if (rawKeywords != null && !rawKeywords.isBlank()) {
            for (String kw : rawKeywords.split(",")) {
                String kwToned = tokenizePadded(kw, false).trim();
                if (kwToned.length() < 2) {
                    continue;
                }
                int wordCount = kwToned.split("\\s+").length;
                // Từ đơn dễ nhập nhằng (VD: "kính" trong "kính điện", "đèn" trong "đèn báo lỗi", "gầm" trong "chảy dầu gầm")
                // chỉ khớp khi query không rơi vào cụm chuyên biệt của nhóm khác, hoặc ưu tiên cụm >= 2 từ
                if (wordCount == 1 && AMBIGUOUS_SINGLE_TONED_WORDS.contains(kwToned)) {
                    if ("kính".equals(kwToned) && tonedPadded.contains(" kính điện ")) {
                        continue;
                    }
                    if ("đèn".equals(kwToned) && tonedPadded.contains(" đèn báo lỗi ")) {
                        continue;
                    }
                    if ("gầm".equals(kwToned) && (tonedPadded.contains(" chảy dầu ") || tonedPadded.contains(" rò dầu "))) {
                        continue;
                    }
                }
                // 1. Khớp nguyên từ giữ dấu thanh tiếng Việt ("cần" != "cấn", "còn" != "côn", "vô" != "vỡ")
                if (tonedPadded.contains(" " + kwToned + " ")) {
                    return true;
                }
                // 2. Khớp không dấu CHỈ cho cụm >= 2 từ rõ nghĩa (độ dài >= 6) hoặc từ kỹ thuật đơn không trùng âm
                String kwAscii = tokenizePadded(kw, true).trim();
                if ((wordCount >= 2 && kwAscii.length() >= 6) || SAFE_ASCII_SINGLE_WORDS.contains(kwAscii)) {
                    if (asciiPadded.contains(" " + kwAscii + " ")) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    private String tokenizePadded(String input, boolean stripAccents) {
        if (input == null || input.isBlank()) {
            return "";
        }
        String s = input.trim().toLowerCase(Locale.ROOT);
        if (stripAccents) {
            s = Normalizer.normalize(s, Normalizer.Form.NFD)
                    .replaceAll("\\p{InCombiningDiacriticalMarks}+", "")
                    .replace('đ', 'd');
        }
        s = s.replaceAll("[^\\p{L}\\p{N}]+", " ").replaceAll("\\s+", " ").trim();
        return s.isEmpty() ? "" : " " + s + " ";
    }
}
