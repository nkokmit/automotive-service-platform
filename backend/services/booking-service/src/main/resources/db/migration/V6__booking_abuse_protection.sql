-- Durable per-customer mutex: quotas must hold across dates and service instances.
CREATE TABLE booking_customer_locks (
    customer_id VARCHAR(36) NOT NULL PRIMARY KEY
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

-- A receipt is committed atomically with the booking. Keys are scoped to a customer.
CREATE TABLE booking_creation_receipts (
    customer_id VARCHAR(36) NOT NULL,
    request_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    booking_id VARCHAR(36) NOT NULL,
    PRIMARY KEY (customer_id, request_key),
    CONSTRAINT fk_booking_receipt_booking FOREIGN KEY (booking_id) REFERENCES bookings(id)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4;

CREATE INDEX idx_bookings_customer_created ON bookings(customer_id, source, created_at);
CREATE INDEX idx_bookings_plate_time ON bookings(license_plate_snapshot, start_at, end_at);