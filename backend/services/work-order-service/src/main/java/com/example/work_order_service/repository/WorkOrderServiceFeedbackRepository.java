package com.example.work_order_service.repository;

import com.example.work_order_service.entity.WorkOrderServiceFeedback;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface WorkOrderServiceFeedbackRepository
        extends JpaRepository<WorkOrderServiceFeedback, UUID> {

    List<WorkOrderServiceFeedback> findByFeedback_Id(UUID feedbackId);

    List<WorkOrderServiceFeedback> findByFeedback_IdInAndServiceId(
            Collection<UUID> feedbackIds, UUID serviceId);
}
