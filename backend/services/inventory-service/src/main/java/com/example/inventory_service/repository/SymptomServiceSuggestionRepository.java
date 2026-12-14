package com.example.inventory_service.repository;

import com.example.inventory_service.entity.SymptomServiceSuggestion;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface SymptomServiceSuggestionRepository extends JpaRepository<SymptomServiceSuggestion, UUID> {

    @Query("""
            SELECT sss
            FROM SymptomServiceSuggestion sss
            JOIN FETCH sss.symptom sy
            JOIN FETCH sss.service sv
            LEFT JOIN FETCH sv.category
            WHERE sy.id IN :symptomIds
              AND sy.isActive = TRUE
              AND sv.isActive = TRUE
            ORDER BY sss.priority ASC, sv.name ASC
            """)
    List<SymptomServiceSuggestion> findActiveBySymptomIds(@Param("symptomIds") Collection<UUID> symptomIds);
}
