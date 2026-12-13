package com.example.booking_service.service;

import com.example.booking_service.dto.request.BookingCreateRequest;
import com.example.booking_service.dto.response.BookingResponse;
import com.example.booking_service.enums.BookingStatus;
import com.example.booking_service.integration.customer.CurrentCustomerIdentity;
import com.example.booking_service.integration.customer.CurrentCustomerIdentityResolver;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.*;

class BookingReplayServiceTest {
    @Test
    void replayDoesNotNeedFutureTimeOrAvailableCatalogAndSchedule() {
        var identityResolver = mock(CurrentCustomerIdentityResolver.class);
        var capacity = mock(CapacityCheckService.class);
        var transactions = mock(BookingTransactionService.class);
        var service = new CustomerBookingServiceImpl(identityResolver, capacity, transactions);
        UUID customer = UUID.randomUUID();
        Jwt token = mock(Jwt.class);
        Instant past = Instant.now().minusSeconds(3600);
        var request = new BookingCreateRequest(past, List.of(UUID.randomUUID()), "51A-12345", null, "retry");
        var expected = new BookingResponse(UUID.randomUUID(), customer, null, "51A-12345", past,
                past.plusSeconds(1800), BookingStatus.CANCELLED, null, List.of(), past, past);
        when(identityResolver.resolve(token)).thenReturn(new CurrentCustomerIdentity(UUID.randomUUID(), customer));
        when(transactions.findCreationReplay(customer, request)).thenReturn(Optional.of(expected));
        assertEquals(expected, service.create(request, token));
        verifyNoInteractions(capacity);
        verify(transactions).findCreationReplay(customer, request);
        verifyNoMoreInteractions(transactions);
    }
}