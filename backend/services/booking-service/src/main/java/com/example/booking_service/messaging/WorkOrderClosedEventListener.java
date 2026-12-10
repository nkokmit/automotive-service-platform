package com.example.booking_service.messaging;

import com.example.booking_service.repository.ProcessedEventRepository;
import com.example.booking_service.service.BookingFulfillmentService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Nhận Work Order đã đóng để đóng lịch hẹn tương ứng.
 *
 * <p>Chỉ đóng booking khi phiếu sửa chữa đã thanh toán xong - đó là lý do event
 * dùng là {@code work-order-closed} chứ không phải {@code work-order-completed}
 * (event kia phát khi còn chờ thu tiền).
 */
@Component
@RequiredArgsConstructor
public class WorkOrderClosedEventListener {

    private final ProcessedEventRepository processedEventRepository;
    private final BookingFulfillmentService bookingFulfillmentService;

    @Value("${app.kafka.topics.work-order-closed:work-order-closed}")
    private String topic;

    @KafkaListener(
            topics = "${app.kafka.topics.work-order-closed:work-order-closed}",
            groupId = "${spring.kafka.consumer.group-id:booking-service}",
            properties = {
                    "spring.json.value.default.type=com.example.booking_service.messaging.WorkOrderClosedEvent",
                    "spring.json.use.type.headers=false",
                    "spring.json.trusted.packages=com.example.booking_service.messaging"
            }
    )
    @Transactional
    public void onWorkOrderClosed(WorkOrderClosedEvent event) {
        if (event == null || event.eventId() == null || event.bookingId() == null) {
            throw new IllegalArgumentException("WorkOrderClosedEvent is missing required data");
        }
        if (!processedEventRepository.markProcessed(
                event.eventId(), topic, WorkOrderClosedEvent.class.getSimpleName(), event.workOrderId())) {
            return;
        }
        bookingFulfillmentService.fulfill(event.bookingId(), event.workOrderId());
    }
}
