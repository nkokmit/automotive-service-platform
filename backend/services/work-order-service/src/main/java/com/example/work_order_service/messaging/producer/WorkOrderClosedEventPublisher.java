package com.example.work_order_service.messaging.producer;

import com.example.work_order_service.messaging.event.WorkOrderClosedEvent;
import com.example.work_order_service.service.OutboxEventService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class WorkOrderClosedEventPublisher {

    private final OutboxEventService outboxEventService;

    @Value("${app.kafka.topics.work-order-closed:work-order-closed}")
    private String topic;

    public void publish(WorkOrderClosedEvent event) {
        outboxEventService.add(
                "WORK_ORDER",
                event.workOrderId(),
                topic,
                WorkOrderClosedEvent.class.getSimpleName(),
                event.eventId(),
                event);
    }
}
