package com.example.inventory_service.repository;

import com.example.inventory_service.entity.Symptom;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface SymptomRepository extends JpaRepository<Symptom, UUID> {
    List<Symptom> findByIsActiveTrueOrderByNameAsc();
}
