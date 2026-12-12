package com.example.booking_service.messaging;

import com.example.booking_service.repository.BookingRepository;
import com.example.booking_service.repository.ProcessedEventRepository;
import com.example.booking_service.service.BookingFulfillmentService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * Nhận Work Order bị hủy để hủy lịch hẹn tương ứng.
 *
 * <p>Trước đây không có listener này: khi khách từ chối báo giá ban đầu, phiếu
 * sửa chữa chuyển CANCELED nhưng lịch hẹn vẫn nằm ở CHECKED_IN - chiếm sức chứa
 * và chặn khách đặt lại cho cùng chiếc xe.
 */
@Component
@Slf4j
@RequiredArgsConstructor
public class WorkOrderCanceledEventListener {

    private final ProcessedEventRepository processedEventRepository;
    private final BookingFulfillmentService bookingFulfillmentService;
    private final BookingRepository bookingRepository;

    @Value("${app.kafka.topics.work-order-canceled:work-order-canceled}")
    private String topic;

    @KafkaListener(
            topics = "${app.kafka.topics.work-order-canceled:work-order-canceled}",
            groupId = "${spring.kafka.consumer.group-id:booking-service}",
            properties = {
                    "spring.json.value.default.type=com.example.booking_service.messaging.WorkOrderCanceledEvent",
                    "spring.json.use.type.headers=false",
                    "spring.json.trusted.packages=com.example.booking_service.messaging"
            }
    )
    @Transactional
    public void onWorkOrderCanceled(WorkOrderCanceledEvent event) {
        if (event == null || event.eventId() == null || event.workOrderId() == null) {
            throw new IllegalArgumentException("WorkOrderCanceledEvent is missing required data");
        }
        if (!processedEventRepository.markProcessed(
                event.eventId(), topic, WorkOrderCanceledEvent.class.getSimpleName(), event.workOrderId())) {
            return;
        }
        // Event mới mang bookingId; event cũ (trước khi bổ sung trường) thì
        // tra ngược qua bookings.work_order_id.
        UUID bookingId = event.bookingId() != null
                ? event.bookingId()
                : bookingRepository.findByWorkOrderId(event.workOrderId())
                        .map(booking -> booking.getId())
                        .orElse(null);
        if (bookingId == null) {
            log.warn("Bỏ qua WorkOrderCanceled: không có lịch hẹn nào gắn work order {}",
                    event.workOrderId());
            return;
        }
        bookingFulfillmentService.cancelForWorkOrder(bookingId, event.workOrderId(), event.reason());
    }
}
