package com.example.work_order_service.integration;

import com.example.work_order_service.exception.ApiException;
import com.example.work_order_service.exception.ErrorCode;
import com.example.work_order_service.integration.client.BookingClient;
import com.example.work_order_service.integration.client.CustomerVehicleClient;
import com.example.work_order_service.integration.client.InventoryServiceClient;
import com.example.work_order_service.integration.contract.BookingContract;
import com.example.work_order_service.integration.contract.CustomerContract;
import com.example.work_order_service.integration.contract.CustomerIdentityContract;
import com.example.work_order_service.integration.contract.InternalServiceQuoteContract;
import com.example.work_order_service.integration.contract.InternalServiceQuotePartContract;
import com.example.work_order_service.integration.contract.InternalPartCatalogContract;
import com.example.work_order_service.integration.contract.ServiceApiResponse;
import com.example.work_order_service.integration.contract.VehicleContract;
import feign.FeignException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertSame;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class WorkOrderIntegrationServiceTest {

    private final UUID bookingId = UUID.randomUUID();
    private final UUID customerId = UUID.randomUUID();
    private final UUID vehicleId = UUID.randomUUID();

    @Mock
    private BookingClient bookingClient;
    @Mock
    private CustomerVehicleClient customerVehicleClient;
    @Mock
    private InventoryServiceClient inventoryServiceClient;

    private WorkOrderIntegrationService integrationService;

    @BeforeEach
    void setUp() {
        integrationService = new WorkOrderIntegrationService(
                bookingClient, customerVehicleClient, inventoryServiceClient);
    }

    @Test
    void loadsVehicleSpecificQuoteUsingVehicleMakeAndModel() {
        UUID serviceId = UUID.randomUUID();
        UUID partId = UUID.randomUUID();
        when(customerVehicleClient.getVehicle(vehicleId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", vehicle(true)));
        when(inventoryServiceClient.getServiceQuote(serviceId, "Maker", "Model"))
                .thenReturn(new ServiceApiResponse<>(0, "Success", new InternalServiceQuoteContract(
                        serviceId, "Oil change", "MAKER", "MODEL", BigDecimal.valueOf(750),
                        45, 1, true, "EXACT", "EXACT",
                        List.of(new InternalServiceQuotePartContract(
                                partId, "OIL-1", "Engine oil", "L", 7,
                                BigDecimal.valueOf(100), true, 10)))));

        var catalog = integrationService.getServiceEstimateCatalog(serviceId, vehicleId, true);

        assertEquals(serviceId, catalog.service().id());
        assertEquals(BigDecimal.valueOf(750), catalog.unitPrice());
        assertEquals(45, catalog.service().durationMinutes());
        assertEquals(7, catalog.bom().get(0).defaultQuantity());
        verify(inventoryServiceClient).getServiceQuote(serviceId, "Maker", "Model");
    }

    @Test
    void carriesWarrantyMonthsFromQuoteIntoServiceCatalog() {
        UUID serviceId = UUID.randomUUID();
        when(customerVehicleClient.getVehicle(vehicleId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", vehicle(true)));
        when(inventoryServiceClient.getServiceQuote(serviceId, "Maker", "Model"))
                .thenReturn(new ServiceApiResponse<>(0, "Success", new InternalServiceQuoteContract(
                        serviceId, "Thay má phanh", "MAKER", "MODEL", BigDecimal.valueOf(750),
                        45, 1, 6, true, "EXACT", "EXACT", List.of())));

        var catalog = integrationService.getServiceEstimateCatalog(serviceId, vehicleId, false);

        // Hạn bảo hành phải đi qua để snapshot vào dòng dịch vụ của Work Order.
        assertEquals(6, catalog.service().warrantyMonths());
    }

    @Test
    void treatsMissingWarrantyMonthsAsNoWarranty() {
        UUID serviceId = UUID.randomUUID();
        when(customerVehicleClient.getVehicle(vehicleId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", vehicle(true)));
        when(inventoryServiceClient.getServiceQuote(serviceId, "Maker", "Model"))
                .thenReturn(new ServiceApiResponse<>(0, "Success", new InternalServiceQuoteContract(
                        serviceId, "Chẩn đoán", "MAKER", "MODEL", BigDecimal.valueOf(200),
                        45, 1, true, "EXACT", "EXACT", List.of())));

        var catalog = integrationService.getServiceEstimateCatalog(serviceId, vehicleId, false);

        assertEquals(0, catalog.service().warrantyMonths());
    }

    @Test
    void resolvesCustomerProfileByAuthenticatedUserId() {
        UUID userId = UUID.randomUUID();
        CustomerIdentityContract customer = new CustomerIdentityContract(customerId, true);
        when(customerVehicleClient.getCustomerByUserId(userId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", customer));

        assertEquals(customer, integrationService.getCustomerByUserId(userId));
        verify(customerVehicleClient).getCustomerByUserId(userId);
    }

    @Test
    void rejectsInactiveCustomerProfileDuringResolution() {
        UUID userId = UUID.randomUUID();
        CustomerIdentityContract customer = new CustomerIdentityContract(customerId, false);
        when(customerVehicleClient.getCustomerByUserId(userId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", customer));

        ApiException exception = assertThrows(ApiException.class,
                () -> integrationService.getCustomerByUserId(userId));

        assertEquals(ErrorCode.UNAUTHORIZED, exception.getErrorCode());
    }

    @Test
    void rejectsInactiveServiceFromInventoryCatalog() {
        UUID serviceId = UUID.randomUUID();
        when(customerVehicleClient.getVehicle(vehicleId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", vehicle(true)));
        when(inventoryServiceClient.getServiceQuote(serviceId, "Maker", "Model"))
                .thenReturn(new ServiceApiResponse<>(0, "Success", new InternalServiceQuoteContract(
                        serviceId, "Oil change", "MAKER", "MODEL", BigDecimal.valueOf(500),
                        30, 1, false, "BASE", "DEFAULT", List.of())));

        ApiException exception = assertThrows(ApiException.class,
                () -> integrationService.getServiceEstimateCatalog(serviceId, vehicleId, false));

        assertEquals(ErrorCode.SERVICE_NOT_ACTIVE, exception.getErrorCode());
    }

    @Test
    void loadsActivePartCatalogForManualEstimatePart() {
        UUID partId = UUID.randomUUID();
        InternalPartCatalogContract part = new InternalPartCatalogContract(
                partId, "FILTER-1", "Oil filter", "pcs", BigDecimal.valueOf(25), true);
        when(inventoryServiceClient.getPart(partId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", part));

        assertEquals(part, integrationService.getPartCatalog(partId));
    }

    @Test
    void rejectsInactivePartFromInventoryCatalog() {
        UUID partId = UUID.randomUUID();
        when(inventoryServiceClient.getPart(partId)).thenReturn(new ServiceApiResponse<>(0, "Success",
                new InternalPartCatalogContract(partId, "FILTER-1", "Oil filter", "pcs",
                        BigDecimal.valueOf(25), false)));

        ApiException exception = assertThrows(ApiException.class,
                () -> integrationService.getPartCatalog(partId));

        assertEquals(ErrorCode.PART_NOT_ACTIVE, exception.getErrorCode());
    }

    @Test
    void mapsMissingPartToDomainError() {
        UUID partId = UUID.randomUUID();
        FeignException.NotFound notFound = mock(FeignException.NotFound.class);
        when(inventoryServiceClient.getPart(partId)).thenThrow(notFound);

        ApiException exception = assertThrows(ApiException.class,
                () -> integrationService.getPartCatalog(partId));

        assertEquals(ErrorCode.PART_NOT_FOUND, exception.getErrorCode());
    }

    @Test
    void acceptsCheckedInBookingWithActiveVehicle() {
        BookingContract booking = booking("CHECKED_IN");
        when(bookingClient.getBooking(bookingId)).thenReturn(new ServiceApiResponse<>(0, "Success", booking));
        when(customerVehicleClient.getCustomer(customerId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", customer()));
        when(customerVehicleClient.getVehicle(vehicleId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", vehicle(true)));

        assertSame(booking, integrationService.requireCheckedInBooking(bookingId).booking());
        verify(customerVehicleClient).getCustomer(customerId);
        verify(customerVehicleClient).getVehicle(vehicleId);
    }

    @Test
    void rejectsBookingThatIsNotCheckedIn() {
        BookingContract booking = booking("CONFIRMED");
        when(bookingClient.getBooking(bookingId)).thenReturn(new ServiceApiResponse<>(0, "Success", booking));

        ApiException exception = assertThrows(ApiException.class,
                () -> integrationService.requireCheckedInBooking(bookingId));

        assertEquals(ErrorCode.BOOKING_NOT_CHECKED_IN, exception.getErrorCode());
    }

    @Test
    void mapsMissingBookingToDomainError() {
        FeignException.NotFound notFound = mock(FeignException.NotFound.class);
        when(bookingClient.getBooking(bookingId)).thenThrow(notFound);

        ApiException exception = assertThrows(ApiException.class,
                () -> integrationService.requireCheckedInBooking(bookingId));

        assertEquals(ErrorCode.BOOKING_NOT_FOUND, exception.getErrorCode());
    }

    @Test
    void rejectsInactiveVehicle() {
        BookingContract booking = booking("CHECKED_IN");
        when(bookingClient.getBooking(bookingId)).thenReturn(new ServiceApiResponse<>(0, "Success", booking));
        when(customerVehicleClient.getCustomer(customerId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", customer()));
        when(customerVehicleClient.getVehicle(vehicleId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", vehicle(false)));

        ApiException exception = assertThrows(ApiException.class,
                () -> integrationService.requireCheckedInBooking(bookingId));

        assertEquals(ErrorCode.VEHICLE_NOT_FOUND, exception.getErrorCode());
    }

    @Test
    void loadsRelatedBookingCustomerAndVehicleForDetail() {
        BookingContract booking = booking("FULFILLED");
        when(bookingClient.getBooking(bookingId)).thenReturn(new ServiceApiResponse<>(0, "Success", booking));
        when(customerVehicleClient.getCustomer(customerId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", customer()));
        when(customerVehicleClient.getVehicle(vehicleId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", vehicle(true)));

        var details = integrationService.getDetailContext(com.example.work_order_service.entity.WorkOrder.builder()
                .bookingId(bookingId)
                .customerId(customerId)
                .vehicleId(vehicleId)
                .build());

        assertEquals(bookingId, details.booking().id());
        assertEquals(customerId, details.customer().id());
        assertEquals(vehicleId, details.vehicle().id());
    }

    @Test
    void requireBookingCheckedInAcceptsMatchingCheckedInBooking() {
        when(bookingClient.getBooking(bookingId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", booking("CHECKED_IN")));

        integrationService.requireBookingCheckedIn(bookingId, customerId, vehicleId);
    }

    @Test
    void requireBookingCheckedInRejectsBookingStillConfirmed() {
        when(bookingClient.getBooking(bookingId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", booking("CONFIRMED")));

        ApiException exception = assertThrows(ApiException.class,
                () -> integrationService.requireBookingCheckedIn(bookingId, customerId, vehicleId));

        assertEquals(ErrorCode.BOOKING_NOT_CHECKED_IN, exception.getErrorCode());
    }

    @Test
    void requireBookingCheckedInRejectsMismatchedVehicle() {
        when(bookingClient.getBooking(bookingId))
                .thenReturn(new ServiceApiResponse<>(0, "Success", booking("CHECKED_IN")));

        ApiException exception = assertThrows(ApiException.class,
                () -> integrationService.requireBookingCheckedIn(bookingId, customerId, UUID.randomUUID()));

        assertEquals(ErrorCode.INTEGRATION_SERVICE_UNAVAILABLE, exception.getErrorCode());
    }

    private BookingContract booking(String status) {
        return new BookingContract(
                bookingId, customerId, vehicleId, null, "51A-12345", null, null,
                status, "WALK_IN", null, null, List.of());
    }

    private VehicleContract vehicle(Boolean active) {
        return new VehicleContract(
                vehicleId, "51A-12345", null, "Maker", "Model", (short) 2024,
                null, null, null, null, 0, null, active);
    }

    private CustomerContract customer() {
        return new CustomerContract(customerId, "Customer", "0123", null, true);
    }
}
