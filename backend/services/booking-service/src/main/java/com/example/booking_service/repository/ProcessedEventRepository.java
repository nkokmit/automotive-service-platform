package com.example.booking_service.repository;

import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import java.util.UUID;

/**
 * Inbox idempotency: ghi nhận event đã xử lý trong CÙNG transaction với nghiệp vụ.
 *
 * <p>{@code INSERT IGNORE} dựa vào primary key {@code event_id}: Kafka giao ít
 * nhất một lần, nên event có thể tới 2 lần và lần sau phải bị bỏ qua.
 */
@Repository
@RequiredArgsConstructor
public class ProcessedEventRepository {

    private final EntityManager entityManager;

    public boolean markProcessed(UUID eventId, String topic, String eventType, UUID aggregateId) {
        int inserted = entityManager.createNativeQuery("""
                        INSERT IGNORE INTO processed_events (event_id, topic, event_type, aggregate_id, processed_at)
                        VALUES (:eventId, :topic, :eventType, :aggregateId, NOW(6))
                        """)
                .setParameter("eventId", eventId.toString())
                .setParameter("topic", topic)
                .setParameter("eventType", eventType)
                .setParameter("aggregateId", aggregateId == null ? null : aggregateId.toString())
                .executeUpdate();
        return inserted == 1;
    }
}
