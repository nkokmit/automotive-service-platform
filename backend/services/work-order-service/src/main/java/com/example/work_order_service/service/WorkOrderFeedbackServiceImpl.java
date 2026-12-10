package com.example.work_order_service.service;

import com.example.work_order_service.dto.request.CreateWorkOrderFeedbackRequest;
import com.example.work_order_service.dto.response.FeedbackEligiblePageResponse;
import com.example.work_order_service.dto.response.FeedbackEligibleWorkOrderResponse;
import com.example.work_order_service.dto.response.HomepageReviewResponse;
import com.example.work_order_service.dto.response.HomepageReviewSummaryResponse;
import com.example.work_order_service.dto.response.WorkOrderFeedbackResponse;
import com.example.work_order_service.entity.WorkOrder;
import com.example.work_order_service.entity.WorkOrderFeedback;
import com.example.work_order_service.entity.WorkOrderServiceFeedback;
import com.example.work_order_service.entity.WorkOrderServiceLine;
import com.example.work_order_service.enums.WorkOrderServiceStatus;
import com.example.work_order_service.enums.WorkOrderStatus;
import com.example.work_order_service.exception.ApiException;
import com.example.work_order_service.exception.ErrorCode;
import com.example.work_order_service.integration.WorkOrderIntegrationService;
import com.example.work_order_service.repository.CompletedServiceLineProjection;
import com.example.work_order_service.repository.FeedbackAggregateProjection;
import com.example.work_order_service.repository.WorkOrderFeedbackRepository;
import com.example.work_order_service.repository.WorkOrderRepository;
import com.example.work_order_service.repository.WorkOrderServiceFeedbackRepository;
import com.example.work_order_service.repository.WorkOrderServiceLineRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import java.util.HashSet;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@Slf4j
@RequiredArgsConstructor
public class WorkOrderFeedbackServiceImpl implements WorkOrderFeedbackService {

    private static final int MAX_PAGE_SIZE = 100;
    private static final int MAX_RECENT_REVIEWS = 10;

    private final WorkOrderRepository workOrderRepository;
    private final WorkOrderFeedbackRepository feedbackRepository;
    private final WorkOrderServiceFeedbackRepository serviceFeedbackRepository;
    private final WorkOrderServiceLineRepository serviceLineRepository;
    private final WorkOrderIntegrationService integrationService;

    @Override
    @Transactional(readOnly = true)
    public FeedbackEligiblePageResponse getEligibleWorkOrders(Jwt jwt, int page, int size) {
        if (page < 0 || size < 1) {
            throw new ApiException(ErrorCode.INVALID_REQUEST, "page phải >= 0 và size phải >= 1");
        }

        UUID customerId = resolveCustomerId(jwt);
        Page<WorkOrder> workOrders = workOrderRepository.findFeedbackEligible(
                customerId,
                WorkOrderStatus.CLOSED,
                PageRequest.of(page, Math.min(size, MAX_PAGE_SIZE)));
        return new FeedbackEligiblePageResponse(
                workOrders.getContent().stream()
                        .map(workOrder -> new FeedbackEligibleWorkOrderResponse(
                                workOrder.getId(),
                                workOrder.getCode(),
                                workOrder.getCreatedAt(),
                                serviceLineRepository
                                        .findCompletedLinesByWorkOrderId(workOrder.getId()).stream()
                                        .map(line -> new FeedbackEligibleWorkOrderResponse.CompletedService(
                                                line.getServiceLineId(),
                                                line.getServiceId(),
                                                line.getSnapshotName()))
                                        .toList()))
                        .toList(),
                workOrders.getNumber(),
                workOrders.getSize(),
                workOrders.getTotalElements(),
                workOrders.getTotalPages());
    }

    @Override
    @Transactional
    public WorkOrderFeedbackResponse submit(
            UUID workOrderId,
            CreateWorkOrderFeedbackRequest request,
            Jwt jwt
    ) {
        UUID customerId = resolveCustomerId(jwt);
        WorkOrder workOrder = workOrderRepository.findByIdForUpdate(workOrderId)
                .orElseThrow(() -> new ApiException(ErrorCode.WORK_ORDER_NOT_FOUND));
        if (!workOrder.getCustomerId().equals(customerId)) {
            throw new ApiException(ErrorCode.UNAUTHORIZED);
        }
        if (workOrder.getStatus() != WorkOrderStatus.CLOSED) {
            throw new ApiException(ErrorCode.INVALID_WORK_ORDER_STATUS_TRANSITION,
                    "Chỉ có thể đánh giá Work Order đã đóng");
        }
        if (feedbackRepository.existsByWorkOrder_Id(workOrderId)) {
            throw new ApiException(ErrorCode.WORK_ORDER_FEEDBACK_ALREADY_EXISTS);
        }

        String comment = request.comment() == null ? null : request.comment().trim();
        if (comment != null && comment.isEmpty()) {
            comment = null;
        }
        List<CreateWorkOrderFeedbackRequest.ServiceRating> requestedRatings =
                request.serviceRatings() == null ? List.of() : request.serviceRatings();
        Map<UUID, WorkOrderServiceLine> completedLines = loadCompletedLines(workOrderId, requestedRatings);

        WorkOrderFeedback feedback = WorkOrderFeedback.builder()
                .workOrder(workOrder)
                .customerId(customerId)
                .rating(request.rating())
                .comment(comment)
                .build();
        try {
            WorkOrderFeedback saved = feedbackRepository.saveAndFlush(feedback);
            List<WorkOrderServiceFeedback> serviceFeedback = requestedRatings.stream()
                    .map(item -> WorkOrderServiceFeedback.builder()
                            .feedback(saved)
                            .serviceLineId(item.serviceLineId())
                            .serviceId(completedLines.get(item.serviceLineId()).getServiceId())
                            .rating(item.rating())
                            .build())
                    .toList();
            serviceFeedbackRepository.saveAllAndFlush(serviceFeedback);
            return toResponse(saved, serviceFeedback, completedLines);
        } catch (DataIntegrityViolationException exception) {
            throw new ApiException(ErrorCode.WORK_ORDER_FEEDBACK_ALREADY_EXISTS);
        }
    }

    /**
     * Kiểm tra các dòng dịch vụ khách muốn chấm điểm: phải thuộc đúng phiếu này,
     * đã hoàn thành, và không bị gửi trùng trong cùng request.
     */
    private Map<UUID, WorkOrderServiceLine> loadCompletedLines(
            UUID workOrderId,
            List<CreateWorkOrderFeedbackRequest.ServiceRating> requestedRatings
    ) {
        if (requestedRatings.isEmpty()) {
            return Map.of();
        }
        Set<UUID> requestedIds = new HashSet<>();
        for (CreateWorkOrderFeedbackRequest.ServiceRating item : requestedRatings) {
            if (!requestedIds.add(item.serviceLineId())) {
                throw new ApiException(ErrorCode.INVALID_REQUEST,
                        "Mỗi dòng dịch vụ chỉ được chấm điểm một lần");
            }
        }
        Map<UUID, WorkOrderServiceLine> lines = serviceLineRepository
                .findByEstimate_WorkOrder_IdOrderByCreatedAtAsc(workOrderId).stream()
                .collect(Collectors.toMap(WorkOrderServiceLine::getId, line -> line));
        Map<UUID, WorkOrderServiceLine> completed = new HashMap<>();
        for (UUID requestedId : requestedIds) {
            WorkOrderServiceLine line = lines.get(requestedId);
            if (line == null) {
                throw new ApiException(ErrorCode.INVALID_REQUEST,
                        "Dòng dịch vụ không thuộc phiếu sửa chữa này");
            }
            if (line.getStatus() != WorkOrderServiceStatus.COMPLETED) {
                throw new ApiException(ErrorCode.INVALID_REQUEST,
                        "Chỉ chấm điểm được dịch vụ đã hoàn thành");
            }
            completed.put(requestedId, line);
        }
        return completed;
    }

    @Override
    @Transactional(readOnly = true)
    public HomepageReviewSummaryResponse getHomepageSummary(int limit) {
        return buildSummary(null, limit);
    }

    @Override
    @Transactional(readOnly = true)
    public HomepageReviewSummaryResponse getServiceSummary(UUID serviceId, int limit) {
        return buildSummary(serviceId, limit);
    }

    private HomepageReviewSummaryResponse buildSummary(UUID serviceId, int limit) {
        if (limit < 1 || limit > MAX_RECENT_REVIEWS) {
            throw new ApiException(ErrorCode.INVALID_REQUEST,
                    "limit phải nằm trong khoảng 1 đến " + MAX_RECENT_REVIEWS);
        }

        FeedbackAggregateProjection aggregate = serviceId == null
                ? feedbackRepository.summarize()
                : feedbackRepository.summarizeByServiceId(serviceId);
        long reviewCount = aggregate == null || aggregate.getReviewCount() == null
                ? 0 : aggregate.getReviewCount();
        long ratingSum = aggregate == null || aggregate.getRatingSum() == null
                ? 0 : aggregate.getRatingSum();
        BigDecimal averageRating = reviewCount == 0
                ? BigDecimal.ZERO.setScale(2)
                : BigDecimal.valueOf(ratingSum)
                        .divide(BigDecimal.valueOf(reviewCount), 2, RoundingMode.HALF_UP);

        List<WorkOrderFeedback> recentFeedback = (serviceId == null
                ? feedbackRepository.findAllByOrderByCreatedAtDescIdDesc(PageRequest.of(0, limit))
                : feedbackRepository.findByCompletedServiceId(serviceId, PageRequest.of(0, limit)))
                .getContent();
        Map<UUID, List<String>> completedServicesByWorkOrder =
                loadCompletedServices(recentFeedback);

        Map<UUID, String> customerNames = loadCustomerNames(recentFeedback);
        // Xem theo dịch vụ thì hiển thị điểm của chính dịch vụ đó; điểm tổng
        // của phiếu có thể khác và không phản ánh dịch vụ đang được xem.
        Map<UUID, Integer> serviceRatings = serviceId == null
                ? Map.of()
                : loadServiceRatings(recentFeedback, serviceId);
        List<HomepageReviewResponse> recentReviews = recentFeedback.stream()
                .map(feedback -> new HomepageReviewResponse(
                        customerNames.get(feedback.getCustomerId()),
                        serviceRatings.getOrDefault(feedback.getId(), feedback.getRating()),
                        feedback.getComment(),
                        feedback.getCreatedAt(),
                        completedServicesByWorkOrder.getOrDefault(
                                feedback.getWorkOrder().getId(), List.of())))
                .toList();
        return new HomepageReviewSummaryResponse(averageRating, reviewCount, recentReviews);
    }

    /** Điểm riêng khách đã chấm cho {@code serviceId}, theo id đánh giá của phiếu. */
    private Map<UUID, Integer> loadServiceRatings(List<WorkOrderFeedback> feedback, UUID serviceId) {
        if (feedback.isEmpty()) {
            return Map.of();
        }
        List<UUID> feedbackIds = feedback.stream().map(WorkOrderFeedback::getId).toList();
        return serviceFeedbackRepository
                .findByFeedback_IdInAndServiceId(feedbackIds, serviceId).stream()
                .collect(Collectors.toMap(
                        item -> item.getFeedback().getId(),
                        WorkOrderServiceFeedback::getRating));
    }

    private Map<UUID, String> loadCustomerNames(List<WorkOrderFeedback> feedback) {
        var customerIds = feedback.stream()
                .map(WorkOrderFeedback::getCustomerId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        if (customerIds.isEmpty()) {
            return Map.of();
        }
        try {
            Map<UUID, String> names = new HashMap<>();
            integrationService.getCustomersBatch(customerIds).forEach((id, customer) -> {
                if (customer.fullName() != null && !customer.fullName().isBlank()) {
                    names.put(id, customer.fullName().trim());
                }
            });
            return names;
        } catch (ApiException exception) {
            log.warn("Cannot load customer names for public reviews: {}", exception.getMessage());
            return Map.of();
        }
    }

    private Map<UUID, List<String>> loadCompletedServices(List<WorkOrderFeedback> feedback) {
        if (feedback.isEmpty()) {
            return Map.of();
        }
        List<UUID> workOrderIds = feedback.stream()
                .map(item -> item.getWorkOrder().getId())
                .toList();
        Map<UUID, List<String>> serviceNames = new HashMap<>();
        for (CompletedServiceLineProjection line :
                serviceLineRepository.findCompletedSnapshotsByWorkOrderIds(workOrderIds)) {
            serviceNames.computeIfAbsent(line.getWorkOrderId(), ignored -> new ArrayList<>())
                    .add(line.getSnapshotName());
        }
        return serviceNames;
    }

    private UUID resolveCustomerId(Jwt jwt) {
        if (jwt == null) {
            throw new ApiException(ErrorCode.UNAUTHENTICATED);
        }
        Object rawClaim = jwt.getClaims().get("userId");
        if (!(rawClaim instanceof String rawUserId) || rawUserId.isBlank()) {
            throw new ApiException(ErrorCode.UNAUTHENTICATED);
        }
        UUID userId;
        try {
            userId = UUID.fromString(rawUserId);
        } catch (IllegalArgumentException exception) {
            throw new ApiException(ErrorCode.UNAUTHENTICATED);
        }
        return integrationService.getCustomerByUserId(userId).customerId();
    }

    private WorkOrderFeedbackResponse toResponse(
            WorkOrderFeedback feedback,
            List<WorkOrderServiceFeedback> serviceFeedback,
            Map<UUID, WorkOrderServiceLine> completedLines
    ) {
        return new WorkOrderFeedbackResponse(
                feedback.getId(),
                feedback.getWorkOrder().getId(),
                feedback.getRating(),
                feedback.getComment(),
                feedback.getCreatedAt(),
                serviceFeedback.stream()
                        .map(item -> new WorkOrderFeedbackResponse.ServiceRatingResponse(
                                item.getServiceLineId(),
                                item.getServiceId(),
                                completedLines.get(item.getServiceLineId()).getSnapshotName(),
                                item.getRating()))
                        .toList());
    }
}
