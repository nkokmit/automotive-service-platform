package com.example.booking_service.service;

import com.example.booking_service.entity.Booking;
import com.example.booking_service.enums.BookingStatus;
import com.example.booking_service.repository.BookingRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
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

    /**
     * Giải phóng lịch hẹn khi phiếu sửa chữa bị hủy.
     *
     * <p>Chỉ áp dụng cho lịch hẹn đã tiếp nhận xe ({@code CHECKED_IN}) và chưa
     * hoàn tất: phiếu bị hủy nghĩa là không còn việc gì để làm với chiếc xe đó,
     * nên giữ trạng thái "đã nhận xe" chỉ làm khách không đặt lại được và
     * xưởng mất một slot. Booking được chuyển sang {@code CANCELLED} để
     * {@link BookingStatus#holdsCapacity()} nhả sức chứa (nó chỉ giữ cho
     * CONFIRMED / CHECKED_IN).
     *
     * @return true nếu booking vừa được hủy, false nếu bỏ qua.
     */
    @Transactional
    public boolean cancelForWorkOrder(UUID bookingId, UUID workOrderId, String reason) {
        Booking booking = bookingRepository.findByIdForUpdate(bookingId).orElse(null);
        if (booking == null) {
            log.warn("Bỏ qua WorkOrderCanceled: không tìm thấy booking {} (workOrder={})",
                    bookingId, workOrderId);
            return false;
        }
        if (booking.getWorkOrderId() != null && !booking.getWorkOrderId().equals(workOrderId)) {
            log.warn("Bỏ qua WorkOrderCanceled: booking {} gắn work order {} nhưng event báo {}",
                    bookingId, booking.getWorkOrderId(), workOrderId);
            return false;
        }
        BookingStatus current = booking.getStatus();
        // CHECKED_IN là trường hợp chính; CONFIRMED phòng khi phiếu bị hủy trước khi nhận xe.
        if (current != BookingStatus.CHECKED_IN && current != BookingStatus.CONFIRMED) {
            log.info("Bỏ qua WorkOrderCanceled: booking {} đang {} nên không cần hủy",
                    bookingId, current);
            return false;
        }

        bookingStatusHistoryService.recordTransition(
                booking,
                current,
                BookingStatus.CANCELLED,
                null,
                reason == null || reason.isBlank()
                        ? "WORK_ORDER_CANCELED"
                        : "WORK_ORDER_CANCELED: " + reason);
        booking.setCancelledAt(Instant.now());
        bookingRepository.saveAndFlush(booking);
        log.info("Đã hủy lịch hẹn {} theo Work Order {}", bookingId, workOrderId);
        return true;
    }
}
