package com.example.billing_service.service;

import com.example.billing_service.exception.ApiException;
import com.example.billing_service.exception.ErrorCode;
import com.example.billing_service.integration.client.CustomerVehicleClient;
import com.example.billing_service.integration.contract.CustomerIdentityContract;
import com.example.billing_service.integration.contract.ServiceApiResponse;
import feign.FeignException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;

import java.util.UUID;

/**
 * Ánh xạ tài khoản đang đăng nhập → hồ sơ khách hàng.
 *
 * <p>Vì sao cần?
 * ------------
 * Cột `invoices.customer_id` chứa **customer id của customer-vehicle-service**,
 * KHÔNG phải user id của user-service. Nên để lấy hóa đơn "của chính mình",
 * billing-service phải tra cầu nối tài khoản → hồ sơ trước.
 *
 * <p>Việc này KHÔNG thể làm bằng `userId` trực tiếp: nếu truyền user id vào
 * điều kiện lọc `invoices.customer_id` thì không khớp dòng nào, và khách
 * không bao giờ thấy hóa đơn của mình.
 *
 * <p>Cơ chế giống hệt `WorkOrderFeedbackServiceImpl#resolveCustomerId` bên
 * work-order-service: đọc claim `userId` trong JWT, rồi gọi
 * `/internal/customers/by-user/{userId}`.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class CurrentCustomerResolver {

    /** Claim `userId` do user-service sinh trong access token. */
    private static final String USER_ID_CLAIM = "userId";

    private final CustomerVehicleClient customerVehicleClient;

    /**
     * Trả về customer id của người đang đăng nhập.
     *
     * @throws ApiException khi token không hợp lệ, tài khoản chưa có hồ sơ
     *                     khách hàng, hoặc customer-vehicle-service không
     *                     tra lời được.
     */
    public UUID resolveCustomerId(Jwt jwt) {
        UUID userId = extractUserId(jwt);

        ServiceApiResponse<CustomerIdentityContract> response;
        try {
            response = customerVehicleClient.getCustomerByUserId(userId);
        } catch (FeignException exception) {
            if (isCustomerNotFound(exception)) {
                throw new ApiException(ErrorCode.CUSTOMER_PROFILE_UNRESOLVED,
                        "Tài khoản chưa được liên kết với hồ sơ khách hàng");
            }
            log.error("Không thể tra hồ sơ khách hàng cho userId={}", userId, exception);
            throw new ApiException(ErrorCode.CUSTOMER_SERVICE_UNAVAILABLE,
                    "Không xác định được hồ sơ khách hàng từ tài khoản hiện tại");
        }

        CustomerIdentityContract customer = response == null ? null : response.result();
        if (response == null || response.code() != 0 || customer == null
                || customer.customerId() == null) {
            log.error("Customer-Vehicle Service trả về hồ sơ khách hàng không hợp lệ cho userId={}", userId);
            throw new ApiException(ErrorCode.CUSTOMER_SERVICE_UNAVAILABLE,
                    "Không xác định được hồ sơ khách hàng từ tài khoản hiện tại");
        }
        if (!Boolean.TRUE.equals(customer.isActive())) {
            throw new ApiException(ErrorCode.CUSTOMER_PROFILE_UNRESOLVED,
                    "Hồ sơ khách hàng hiện không hoạt động");
        }
        return customer.customerId();
    }

    /**
     * Phân biệt "không có hồ sơ khách hàng" với "service lỗi".
     *
     * <p>customer-vehicle-service trả HTTP 400 kèm mã nghiệp vụ {@code 2001}
     * (CUSTOMER_NOT_FOUND) khi tài khoản chưa có hồ sơ — vì exception handler
     * bên đó map mọi {@code ApiException} về 400. Nên phải đọc body để biết
     * đây là "chưa liên kết" (lỗi của người dùng) hay "service hỏng" (lỗi hệ
     * thống) — hai trường hợp này cần thông báo khác nhau.
     */
    private boolean isCustomerNotFound(FeignException exception) {
        if (exception.status() == 404) {
            return true;
        }
        String body = exception.contentUTF8();
        return body != null && body.contains("\"code\":2001");
    }

    /**
     * Đọc claim {@code userId} từ JWT.
     *
     * <p>Fail closed: token thiếu/sai claim thì từ chối, không suy đoán danh
     * tính — nếu suy đoán sai thì khách có thể thấy hóa đơn của người khác.
     */
    private UUID extractUserId(Jwt jwt) {
        if (jwt == null) {
            throw new ApiException(ErrorCode.UNAUTHENTICATED);
        }
        String rawUserId = jwt.getClaimAsString(USER_ID_CLAIM);
        if (rawUserId == null || rawUserId.isBlank()) {
            throw new ApiException(ErrorCode.UNAUTHENTICATED, "Token không có claim userId");
        }
        try {
            return UUID.fromString(rawUserId.trim());
        } catch (IllegalArgumentException exception) {
            log.warn("Claim userId không phải UUID hợp lệ: {}", rawUserId);
            throw new ApiException(ErrorCode.UNAUTHENTICATED, "Token không có claim userId hợp lệ");
        }
    }
}
