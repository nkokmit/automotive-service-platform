package com.example.booking_service.service;

import com.example.booking_service.entity.Booking;
import com.example.booking_service.enums.BookingStatus;
import com.example.booking_service.repository.BookingRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * Đóng lịch hẹn khi phiếu sửa chữa đã kết thúc (đã thanh toán).
 *
 * <p>Trước đây việc này do nhân viên bấm nút "Hoàn thành" ở màn hình lịch hẹn,
 * độc lập hoàn toàn với phiếu sửa chữa. Xe còn đang sửa vẫn có thể bị đóng, hoặc
 * ngược lại đã xong mà không ai bấm nên booking giữ sức chứa mãi mãi. Giờ
 * {@code CHECKED_IN -> FULFILLED} chỉ xảy ra khi Work Order chuyển CLOSED.
 */
@Service
@Slf4j
@RequiredArgsConstructor
public class BookingFulfillmentService {

    private final BookingRepository bookingRepository;
    private final BookingStatusHistoryService bookingStatusHistoryService;

    /**
     * @return true nếu booking vừa được đóng, false nếu bỏ qua (đã đóng, hoặc
     *         đang ở trạng thái không còn gì để đóng).
     */
    @Transactional
    public boolean fulfill(UUID bookingId, UUID workOrderId) {
        Booking booking = bookingRepository.findByIdForUpdate(bookingId).orElse(null);
        if (booking == null) {
            log.warn("Bỏ qua WorkOrderClosed: không tìm thấy booking {} (workOrder={})",
                    bookingId, workOrderId);
            return false;
        }
        if (booking.getWorkOrderId() != null && !booking.getWorkOrderId().equals(workOrderId)) {
            // Event lạ hoặc dữ liệu không nhất quán - không được đóng nhầm lịch hẹn.
            log.warn("Bỏ qua WorkOrderClosed: booking {} gắn work order {} nhưng event báo {}",
                    bookingId, booking.getWorkOrderId(), workOrderId);
            return false;
        }
        if (booking.getStatus() == BookingStatus.FULFILLED) {
            return false;
        }
        if (booking.getStatus() != BookingStatus.CHECKED_IN) {
            log.warn("Bỏ qua WorkOrderClosed: booking {} đang {} chứ không phải CHECKED_IN",
                    bookingId, booking.getStatus());
            return false;
        }

        bookingStatusHistoryService.recordTransition(
                booking,
                BookingStatus.CHECKED_IN,
                BookingStatus.FULFILLED,
                null,
                "WORK_ORDER_CLOSED");
        bookingRepository.saveAndFlush(booking);
        log.info("Đã đóng lịch hẹn {} theo Work Order {}", bookingId, workOrderId);
        return true;
    }
}
