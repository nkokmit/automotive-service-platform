# Báo cáo lỗi - He thong quan ly thoi gian giao viec cho tho

Ngay: 29/11/2026
Pham vi: `work-order-service`, `staff-service`, `frontend`

---

## A. BAI TOAN GOC

Vi du keo: tho lam ca `CA-FULL` 08:00-17:00. Da gan cho ho sua chua dieu hoa luc 09:00,
viec do mat 2 tieng den 11:00.

Cau hoi:
1. Trong khoang 09:00-11:00, tho co ban khong?
2. Neu ban, he thong xu ly ra sao de tho nhan nhiem vu tiep theo?
3. He thong lam gi de quan ly thoi gian giao viec, bao ban, va nhan vien trong thoi gian ranh?

---

## B. CAU TRA LOI HIEN TRUONG (doc code that)

### B1. Co 2 loai "ban" rieng biet

**Loai A - "Ngoai ca"**: tho co ca lam viec phu het khung gio hay khong.
Kiem tra boi `MechanicSchedulingService.requireWithinShift()` (dong 133).
Du lieu tu `staff-service` (lich dinh ky - ngay nghi + ngoai leu).

**Loai B - "Dang ban"**: tho da duoc gan vao dong dich vu khac co khung gio chong lan.
Kiem tra boi `MechanicSchedulingService.requireNoTimeConflict()` (dong 188).
Du lieu tu bang `work_order_service_line_technicians` trong `work-order-service`.

### B2. Co che tao trang thai "ban"

Buoc 1 - Tinh khung gio du kien (cong don tu `booking.startAt`):

```
MechanicSchedulingService.resolveWindow()  (dong 76)
```

Cac dong trong CUNG mot bao gia chay noi tiep nhau. Vi du bao gia 3 dong (60' + 120' + 45'),
booking luc 09:00:

| Dong                     | Khung gio     |
|--------------------------|---------------|
| Thay loc dau (60')       | 09:00 - 10:00 |
| Thay dia phanh (120')    | 10:00 - 12:00 |
| Bao duong AC (45')       | 12:00 - 12:45 |

Buoc 2 - Chot khung gio vao database luc gan:

```
WorkOrderServiceLineTransaction.assign()  (dong 110-114)
  line.setPlannedStartAt(window.startAt());
  line.setPlannedEndAt(window.endAt());
```

Day la mau chot. Tu luc nay tho bi "chiem" trong khoang 09:00-11:00.

Buoc 3 - Truy van xung dot (dieu kien chong lan chuan):

```
WorkOrderServiceLineTechnicianRepository.findConflictingAssignments()  (dong 36-43)
  a.start < b.end AND b.start < a.end
  Chi tinh dong APPROVED / IN_PROGRESS
```

Buoc 4 - Ket qua tra ve UI:

```
MechanicAvailabilityService.listAvailableMechanics()  (dong 66-92)
  reason = "Ngoai ca lam viec"  |  "Dang ban"
  busyUntil = thoi diem het ban
```

UI tach 2 nhom optgroup "Dang ranh" / "Khong ranh" (option khong ranh bi `disabled`):
`frontend/src/modules/admin/AdminWorkOrderDetail.tsx` dong 1561-1583.

### B3. "Nhan nhiem vu tiep theo" - he thong xu ly the nao

**KHONG co tu dong gan viec.** `assign()` chi chay khi admin bam nut "Gan".
Grep `@Scheduled` trong `work-order-service` chi thay 2 job khong lien quan:
`OutboxPollingService` (day event Kafka) va `ProcessedEventCleanupService` (don bang).

**NHUNG co 2 co che "tu ranh":**

1. **Tho bam "Hoan thanh"** (`TechnicianWorkOrders.tsx`):

```
APPROVED -> [Bam "Bat dau"] -> IN_PROGRESS -> [Bam "Hoan thanh"] -> COMPLETED
```

Khi `status = COMPLETED`, dong roi khoi truy van xung dot (chi tinh
`APPROVED`/`IN_PROGRESS`) => **tho tu dong ranh lap tuc**.

2. **Hoan thanh phieu** (`WorkOrderCompletionTransaction` dong 167-172) dong nhat
moi hang muc `APPROVED`/`IN_PROGRESS` => tho ranh hang loat.

**KHONG co hang doi nhiem vu.** `GET /api/work-order-service-lines/me` chi tra ve
viec DA DUOC GAN. Tho phai cho admin gan.

---

## C. CAC LOI PHAT HIEN (CHUA SUA)

### LOI 1 - Bao gia bo sung tinh sai khung gio (NGHIEM TRONG)

**File**: `WorkOrderServiceLineTransaction.java` dong 85-86

```java
List<WorkOrderServiceLine> siblings =
        serviceLineRepository.findByEstimateIdOrdered(line.getEstimate().getId());
```

`siblings` chi lay dong **trong cung estimate**, nhung khung gio tinh tu
`booking.startAt`.

**Hau qua**: neu phieu co bao gia ban dau (3 dong, 09:00-12:45) va tao **bao gia
bo sung** (them hang muc phat sinh), cac dong cua bao gia bo sung cung tinh tu
09:00 => **trung khung gio voi bao gia ban dau**.

=> 2 hang muc khac nhau cung chiem 1 tho trong cung khung gio =>
**he thong cho phep gan trung thuc te**.

**Huong sua**: tinh `bookingStart` cong don **tu ca bao gia ban dau + bo sung**
theo thu tu estimate, thay vi reset ve `booking.startAt` cho moi estimate.

---

### LOI 2 - `planned_start_at` la DU KIEN, khong phai THUC TE

Khung gio tinh tu `duration_minutes` trong catalog. Neu tho lam lau hon (cho linh
kien, xe kho), he thong **khong biet** => van ghi `planned_end_at = 11:00`.

**Hau qua**: tho lam thuc te den 12:30, he thong tuong ranh tu 11:00 => admin gan
phieu 11:00-13:00 => **gan trung thuc te**.

**Neu tho quen bam "Hoan thanh"**, dong ket o `IN_PROGRESS` vo thoi han => tho bi
coi la ban **vo thoi han**.

**Huong sua**: them `actual_start_at` / `actual_end_at`.
- Bam "Bat dau" => ghi `actual_start_at`
- Bam "Hoan thanh" => ghi `actual_end_at`
- Truy van xung dot dung khoang thuc te (fallback ve du kien)

---

### LOI 3 - Tho phu khong thay viec duoc gan (BUG THAT)

**File**: `WorkOrderServiceLineRepository.java` dong 42-44

```java
List<WorkOrderServiceLine> findByAssignedTechIdOrderByCreatedAtAsc(UUID assignedTechId);
```

`listAssigned()` chi query cot legacy `assigned_tech_id`, chi chua **tho chinh**
(nguoi dau tien trong `mechanicIds`).

**Hau qua**: dich vu can 2 tho => tho thu 2:
- Khong thay viec trong `GET /api/work-order-service-lines/me`
- Khong bam duoc "Bat dau" / "Hoan thanh" (vi `requireAssignedMechanic()` so
  voi `assignedTechId`)

=> **Tho thu 2 bi "vo hinh"**, khong the tu cap nhat tien do.

**Huong sua**:
- `listAssigned()` => query bang con `work_order_service_line_technicians`
- `requireAssignedMechanic()` => kiem tra membership thay vi so `assignedTechId`

---

### LOI 4 - `busyUntil` frontend khong dung

Backend tra `busyUntil` trong `AvailableMechanicResponse`, nhung grep toan bo
`frontend/src` **khong co cho nao doc** field nay.

UI chi hien "Dang ban", khong hien "ban den HH:mm".

**Huong sua**: hien "ban den HH:mm" trong option khong ranh.

---

### LOI 5 - Endpoint `workload` co backend nhung khong co man hinh

`GET /api/work-order-service-lines/workload`:
- Da co backend (`WorkOrderServiceLineTransaction.getWorkload()`)
- Quyen `SERVICE_LINE_ASSIGN`, `STAFF_SCHEDULE_READ`, `WORK_ORDER_READ`
- **KHONG co loi goi nao tu frontend**
- `frontend/src/api/types.ts` **khong co** `TechnicianWorkloadResponse`

Day la tinh nang "xem lich khong can quyen phan cong" da hoan thien backend nhung
chua dung duoc.

**Huong sua**: them man hinh "Lich tho" goi endpoint workload.

---

### LOI 6 - UI chi cho gan 1 tho du backend ho tro N tho

**File**: `frontend/src/modules/admin/AdminWorkOrderDetail.tsx` dong 1550-1554

```tsx
workOrderServiceLineApi.assign(line.id, [e.target.value])
```

Dropdown `<select>` don => gui `mechanicIds: [mot tho]`.
Backend yeu cau so thoe **dung bang** `requiredTechs` => `6112 INSUFFICIENT_TECHNICIANS`.

=> Voi dich vu can 2 tho, **UI hien tai KHONG gan duoc** du backend da ho tro day du.

**Huong sua**: doi dropdown sang multi-select. Phan dem `(2/3 tho)` **da co san**
o dong 1529 nhung UI chua dung.

---

### LOI 7 - Xoa phieu / huy phieu khong giai phong nhan luc

**File**: `WorkOrderDeletionTransaction.java` dong 85-89

```java
estimateRepository.deleteAllByWorkOrder_Id(workOrderId);
workOrderRepository.delete(workOrder);
```

`deleteAllByIdServiceLineId()` chi duoc goi trong `assign()` (dong 97).
`WorkOrderServiceLineTechnician` khong co quan he voi `Estimate` trong JPA
(chi la `@JoinColumn` read-only), nen **khong duoc `ON DELETE CASCADE`**.

=> Cac dong trong bang `work_order_service_line_technicians` cua phieu bi xoa
co the **con lai orphan** trong DB.

**Huong sua**: them `deleteAllByServiceLineIdIn(...)` truoc khi xoa estimate,
hoac them FK cascade dung trong migration.

---

## D. BANG TONG HOP

| # | Loi | Muc do | File chinh |
|---|-----|--------|------------|
| 1 | Bao gia bo sung trung khung gio | Nghiem trong | `WorkOrderServiceLineTransaction.java` |
| 2 | Du kien != thuc te | Nghiem trong | `WorkOrderServiceLine.java`, `WorkOrderServiceLineTransaction.java` |
| 3 | Tho phu khong thay viec | Cao | `WorkOrderServiceLineRepository.java` |
| 4 | `busyUntil` khong dung | Thap | `AdminWorkOrderDetail.tsx` |
| 5 | Endpoint workload khong co UI | Trung binh | `AdminStaff.tsx` / trang moi |
| 6 | UI chi gan 1 tho | Cao | `AdminWorkOrderDetail.tsx` |
| 7 | Orphan `..._line_technicians` khi xoa phieu | Trung binh | `WorkOrderDeletionTransaction.java` |

---

## E. DE XUAT THU TU LAM

**Uu tien 1** (anh huong truc tiep toi cong viec kiem thu hang ngay):
- Loi 3 - tho phu khong thay viec
- Loi 6 - UI khong gan duoc nhieu tho

**Uu tien 2** (chat luong du lieu lich):
- Loi 1 - bao gia bo sung trung khung gio
- Loi 2 - them khung gio thuc te

**Uu tien 3** (hoan thien tinh nang):
- Loi 4 - hien `busyUntil`
- Loi 5 - man hinh "Lich tho"
- Loi 7 - don orphan khi xoa phieu

---

## F. GHI CHU KHI BAO YEU CAU SUA

Nen noi ro:
1. Sua loi nao truoc, thu tu uu tien
2. Co can migration DB moi khong (Loi 2 va Loi 7 can)
3. Co can backfill du lieu cu khong (Loi 2 can - cac dong da gan co `planned_*`)
4. Co can update test khong (Loi 1, 2, 3 can them test)
