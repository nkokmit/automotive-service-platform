package com.example.work_order_service.repository;

import java.util.UUID;

public interface CompletedServiceLineProjection {

    UUID getWorkOrderId();

    String getSnapshotName();

    /** Chỉ có ở {@code findCompletedLinesByWorkOrderId} - null ở query theo nhiều phiếu. */
    UUID getServiceLineId();

    /** Chỉ có ở {@code findCompletedLinesByWorkOrderId} - null ở query theo nhiều phiếu. */
    UUID getServiceId();
}
