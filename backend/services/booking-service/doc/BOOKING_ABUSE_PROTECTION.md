# Booking abuse protection

## Default policy

- Customer ONLINE creation: at most 3 active bookings. Active means CHECKED_IN,
  or CONFIRMED whose end time has not passed. Staff-created bookings also count
  toward the customer's active total.
- At most 5 successful ONLINE creations per customer in a rolling 600-second
  window. Cancellation/no-show does not reset this counter. Failed creations
  and idempotent replays do not consume it.
- Staff PHONE/WALK_IN creation bypasses customer quotas, but not plate overlap.
- Creation and rescheduling through either channel reject overlapping active
  bookings for the normalized license plate. Adjacent intervals are allowed.

Environment variables: `BOOKING_MAX_ACTIVE`, `BOOKING_MAX_CREATIONS`,
`BOOKING_CREATION_WINDOW_SECONDS`. All must be positive integers.

## Idempotency

POST `/api/bookings` accepts optional JSON field `idempotencyKey` (1–128 ASCII
letters, digits, underscores or hyphens). The same customer/key/payload returns
the existing booking without creating history or publishing another event.
Changing the payload with the same key returns 409 / code 5007. Keys remain
reserved even if the booking is cancelled. The response reflects its current
state. Existing clients without a key remain supported and are still subject
to quotas and overlap validation.

The shared frontend API client generates keys, coalesces simultaneous identical
submissions and retains keys after errors for retries while the page remains
open. This is not durable across a browser reload. API clients requiring durable
retry behavior should persist and explicitly reuse their own key.

## Concurrency and deployment

Flyway V6 creates per-customer mutex rows, creation receipts and query indexes.
Deploy the migration with booking-service; no manual SQL or new library is needed.
The customer mutex is acquired before day capacity locks. Creation uses
READ_COMMITTED so a request waiting for a lock sees the previous committed
booking. Receipts and bookings commit/rollback in the same transaction.
Rescheduling also uses READ_COMMITTED for overlap checks after acquiring locks.

The existing scheduler assumes bookings do not span midnight; day locking shares
that invariant. Do not enable overnight bookings without revisiting day locks.

HTTP errors: 5004 active limit -> 409; 5005 creation rate -> 429;
5006 vehicle overlap -> 409; 5007 idempotency conflict -> 409.

This limits booking creation abuse, not all HTTP request volume. It does not
replace gateway/WAF request-rate limits, multi-account abuse detection, IP-based
controls, deposits or no-show sanctions. Rejected requests can still incur
identity/catalog/schedule lookups before transactional validation.

## Verification

- Run booking-service Maven tests (including BookingProtectionIntegrationTest).
- Run frontend build and `tsx scripts/check-booking-submission.ts`.
- Integration tests use actual JPA/JDBC transactions and concurrent connections
  on H2 MySQL mode. They execute V6 with only MySQL charset/collation stripped.
  Verify migrations and lock behavior on MySQL before production deployment.