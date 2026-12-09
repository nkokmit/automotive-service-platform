package com.example.staff_service.controller;

import com.example.staff_service.common.ApiResponse;
import com.example.staff_service.dto.response.InternalMechanicResponse;
import com.example.staff_service.repository.StaffMemberRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Danh sách kỹ thuật viên cho service nội bộ.
 *
 * <p>Chỉ trả về tối thiểu id/mã/họ tên/chức vụ của những nhân viên được đánh
 * dấu là kỹ thuật viên và đang hoạt động - đủ để {@code work-order-service}
 * dựng danh sách chọn thợ mà không cần authority quản lý nhân viên.
 */
@RestController
@RequestMapping("/internal")
@RequiredArgsConstructor
public class InternalMechanicController {

    private final StaffMemberRepository staffMemberRepository;

    @GetMapping("/mechanics")
    @PreAuthorize("hasAuthority('INTERNAL_STAFF_CAPACITY_READ')")
    public ApiResponse<List<InternalMechanicResponse>> getMechanics() {
        List<InternalMechanicResponse> result = staffMemberRepository
                .findByIsActiveTrueAndIsMechanicTrueOrderByEmployeeCodeAsc()
                .stream()
                .map(staff -> new InternalMechanicResponse(
                        staff.getId(),
                        staff.getEmployeeCode(),
                        staff.getFullName(),
                        staff.getPosition()))
                .toList();
        return ApiResponse.success(result);
    }
}
