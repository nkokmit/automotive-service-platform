# work-order-service

## Responsibility

This is the **core business service** of the garage system.

It manages the full vehicle repair lifecycle:

``` text
Vehicle Check-in
   ↓
Estimate
   ↓
Customer approval
   ↓
Technician assignment
   ↓
Repair progress
   ↓
Completion
   ↓
Billing/payment completion
```

## Database

`work_order_service`

## Work Order creation

A Work Order is created only when a Service Advisor checks in the
vehicle.

Required intake information includes:

-   `bookingId`
-   `customerId`
-   `vehicleId`
-   Current odometer
-   Vehicle condition at reception
-   Relevant customer notes/inherited booking information

Do not create Work Orders automatically from `BookingConfirmed`.

## State machine

``` text
Created / Draft
       ↓
Diagnosing
       ↓
Pending Approval
       │
       ├── Reject all → Canceled
       │
       ↓
In Progress
       ↓
Completed
       ↓
Pending Payment
       ↓
Closed
```

## Estimate

An estimate may contain multiple items.

Customer can approve individual items.

Example:

``` text
Item A → Approved
Item B → Approved
Item C → Rejected
```

Only approved items are executed.

Work Order Service snapshots service and part details when adding a service
to an estimate. It reads the Work Order's vehicle from Customer-Vehicle
Service and calls Inventory Service's internal quote endpoint synchronously
with vehicle `make` and `model`; it does not read Inventory Service's database.
The quote's unit price, duration, technician requirement and selected BOM are
snapshotted. An advisor may pass `customUnitPrice` to override the quoted labor
price. `autoExpandBom` defaults to true for backward compatibility and can be
disabled when the estimate should not create BOM part lines. BOM-generated
part lines retain their existing `source_service_line_id` as an indexed, non-FK
reference so removing a service removes only its generated parts, not manually
added part lines. The estimate remains the owning relationship for every part
line; source-line cleanup is performed transactionally by Work Order Service.

New service and BOM part lines start in `PENDING`. Services can be added only
to a `DRAFT` estimate. Manually added parts are snapshotted from Inventory
Service's internal part catalog, including the requested quantity and current
selling price; they can be added only to a `DRAFT` estimate. Service and part
lines can be removed while the estimate is `DRAFT` or `PENDING_APPROVAL`;
estimates with a final decision cannot be modified through these operations.
Submitting an initial estimate moves a `DIAGNOSING` Work Order to
`PENDING_APPROVAL`. Submitting a supplementary estimate while its Work Order
is `IN_PROGRESS` leaves the Work Order status unchanged.

## Supplementary estimate

If a new problem is discovered during repair:

``` text
In Progress
   ↓
New issue
   ↓
Supplementary Estimate
   ↓
Customer decision
   ├── Approved → execute
   └── Rejected → skip
```

Create an initial estimate only while the Work Order is `DIAGNOSING`; create
a supplementary estimate only while it is `IN_PROGRESS`. Submitting a
supplementary estimate does not change the Work Order status.

## Technician assignment

Work Order supports technician assignment.

`assignedTechId` stores the Staff Service `staffId`, not the User Service
`userId`. Resolve the authenticated mechanic through Staff Service's
`GET /api/staff/by-user/{userId}` endpoint. Assignment is allowed for approved
service lines on an in-progress Work Order; validate the referenced staff
profile is active. Only the assigned mechanic may start or complete that
service line. Do not introduce scheduling rules.

Service line progress is `APPROVED → IN_PROGRESS → COMPLETED`; persist
`completed_at` when marking a line complete.

## Cancellation

Cancel a Work Order only from `CREATED`, `DIAGNOSING`, or `PENDING_APPROVAL`.
Do not cancel an `IN_PROGRESS` or later Work Order. If part reservations remain,
publish `PartsReleaseRequestedEvent` after the cancellation transaction commits;
Inventory releases each reservation idempotently. A reservation result arriving
after cancellation must also trigger release instead of moving the Work Order
back to `IN_PROGRESS`.

## API permissions

All Work Order, Estimate, service-line, and part endpoints require
`@PreAuthorize` permission checks using the `authorities` JWT claim. Permission
names are seeded by user-service migration `V14__seed_work_order_service_permissions.sql`.
`ADMIN` and `MANAGER` receive Work Order management permissions; MANAGER covers
Advisor operations because the current role seed has no `ADVISOR` role.
`MECHANIC` receives only assigned service-line and part-operation permissions.
`CUSTOMER` receives none. A permission denial returns HTTP 403 with error code
`1403`.

| Permission | API operation |
| --- | --- |
| `WORK_ORDER_READ` | Read/search Work Orders |
| `WORK_ORDER_CREATE` | Create Work Orders |
| `WORK_ORDER_DIAGNOSIS_START` | Start diagnosis |
| `WORK_ORDER_COMPLETE` / `WORK_ORDER_CANCEL` | Complete/cancel Work Orders |
| `ESTIMATE_READ` / `ESTIMATE_CREATE` | Read/create Estimates |
| `ESTIMATE_UPDATE` | Add/remove Estimate lines |
| `ESTIMATE_SUBMIT` / `ESTIMATE_DECISION_RECORD` | Submit/record decisions |
| `SERVICE_LINE_ASSIGN` | Assign mechanics |
| `SERVICE_LINE_READ_ASSIGNED` | Read the mechanic's assigned lines |
| `SERVICE_LINE_START` / `SERVICE_LINE_COMPLETE` | Update assigned-line progress |
| `PART_ISSUE` / `PART_RELEASE` | Issue/release reserved parts |
| `WARRANTY_READ_SELF` | Read own warranty certificates |
| `WARRANTY_READ` | Read the shop-wide warranty certificate list |

## Warranty certificates

A warranty certificate is the proof that a completed service line is covered
for a period of time. It is a child of the Work Order - not of the vehicle
service history - so it lives in `work_order_service` and may reference
`work_orders` with a foreign key. Cross-service ids (`customer_id`,
`vehicle_id`, `service_id`) are stored as plain UUIDs without foreign keys
(GLOBAL_RULES §2).

Relationships:

``` text
work_orders ──1:N──> warranty_certificates        (FK, ON DELETE CASCADE)
work_order_services ──1:1──> warranty_certificates (FK, ON DELETE CASCADE)
```

The second foreign key mirrors `work_order_service_feedback`: deleting an
estimate cascades to its service lines, and the certificates issued from
those lines must disappear with them - otherwise a certificate would point at
a service line that no longer exists.

Lifecycle:

``` text
Service added to estimate
   ↓  (warranty_months snapshotted from inventory-service catalog)
Work Order completed → PENDING_PAYMENT
   ↓  (same transaction: WorkOrderCompletionTransaction)
One certificate per COMPLETED service line with warranty_months > 0
```

Key rules:

- The warranty period is snapshotted onto `work_order_services.warranty_months`
  when the service is added to the estimate. Changing the catalog value later
  must not alter certificates already issued.
- Only `COMPLETED` service lines get a certificate. `REJECTED` lines were
  never performed.
- `UNIQUE (service_line_id)` makes issuance idempotent; a Work Order cannot
  be completed twice.
- `expires_at = issued_at + warranty_months` months. The current status
  (`ACTIVE` / `EXPIRED`) is derived at read time from `expires_at` - there is
  no scheduled job and no status column, so the status filter and the status
  reported by the API always agree.
- Certificates are read-only from the API: there is no create or delete
  endpoint. The warranty period is a commitment already made to the customer.

## Real-time progress

Work Order owns repair progress.

Do not introduce WebSocket/SSE or another transport unless required by
the task or already present in the project.

## Inventory integration

When an Estimate is finalized and approved Work Order part lines require
parts:

``` text
Approved part lines
      ↓
PartsReservationRequestedEvent
      ↓
Inventory Service reserves stock
      ↓
PartsReservedEvent / PartsReservationFailedEvent
```

Only approved part lines are sent for reservation. Work Order records the
reservation result asynchronously; it never assumes reservation succeeded.
Stock is deducted later when parts are issued.

Work Order Service must never modify Inventory DB directly.

## Billing integration

When repair is completed:

``` text
WorkOrderCompleted
      ↓
Billing Service
      ↓
Invoice
      ↓
Payment
      ↓
Closed
```

Billing owns Invoice and Payment.
Completion requires every service line to be completed or rejected, releases
unused part reservations through Inventory Service, and transitions the Work
Order through `COMPLETED` to `PENDING_PAYMENT`. `WorkOrderCompletedEvent`
contains service price snapshots and only the quantities of parts actually
issued, so Billing does not need current catalog prices.

## Events

Expected domain events include:

-   WorkOrderCreated
-   VehicleCheckedIn
-   EstimateCreated
-   EstimateApproved
-   WorkOrderCompleted

Use existing project event names if already implemented.
