package com.example.billing_service.service;

import com.example.billing_service.dto.response.InvoicePageResponse;
import com.example.billing_service.dto.response.InvoiceResponse;
import com.example.billing_service.enums.InvoiceStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public interface InvoiceService {

    InvoiceResponse createFromWorkOrder(UUID workOrderId, UUID issuedBy);

    InvoicePageResponse search(
            InvoiceStatus status,
            UUID customerId,
            Instant from,
            Instant to,
            int page,
            int size
    );

    InvoiceResponse get(UUID invoiceId);

    /**
     * Chi tiết hóa đơn của CHÍNH khách đang đăng nhập.
     *
     * <p>Khác {@link #get(UUID)}: bản để quản trị trả về bất kỳ hóa đơn nào,
     * bản này kiểm tra `invoice.customerId` có khớp hồ sơ của caller hay không
     * rồi mới trả về — nếu không khớp thì trả 404 (không tiết lộ sự tồn tại
     * của hóa đơn người khác).
     */
    InvoiceResponse getMine(UUID invoiceId, UUID customerId);

    InvoicePageResponse getMine(UUID customerId, int page, int size);

    InvoiceResponse updateDiscount(UUID invoiceId, BigDecimal discountAmount, String note);

    InvoiceResponse voidInvoice(UUID invoiceId, String reason);
}
