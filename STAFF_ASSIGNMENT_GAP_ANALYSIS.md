# Kiểm tra: luồng phân công nhân viên & ca rảnh cho phiếu sửa chữa

> Ngày kiểm tra: 29/11/2026 · Môi trường: `docker compose` local (đang chạy đầy đủ)

---

## 1. Kết luận tóm tắt

| Câu hỏi của bạn | Trạng thái |
|---|---|
| Backend có biết **nhân viên có ca rảnh** không? | ✅ **Có** - `staff-service` tổng hợp lịch, `booking-service` dùng sweep-line kiểm tra sức chứa khi đặt lịch |
| Backend có **kết nối** phần ca rảnh với **phiếu sửa chữa** không? | ❌ **KHÔNG** - `work-order-service` khi phân công **không** kiểm tra ca làm việc, cũng **không** kiểm tra xung đột giờ |
| 1 nhân viên có thể làm nhiều phiếu cùng lúc không? | ⚠️ **Có, và không có quy luật gì cả** - đã kiểm chứng thực tế bên dưới |
| Frontend đã kết nối? | ⚠️ **Một nửa** - có màn hình lịch trình & tra cứu NV rảnh, nhưng **màn hình phân công không dùng** dữ liệu rảnh |

**Nói ngắn gọn:** phần "lịch trình / ca làm việc" đã làm khá đầy đủ ở `staff-service` và đã có UI. Nhưng **mối liên kết giữa lịch trình và việc phân công thợ trong phiếu sửa chữa thì chưa tồn tại**. Đây là một khoảng trống thật, không phải chỉ là thiếu dữ liệu demo.

---

## 2. Những gì ĐÃ có (và dùng được)

### 2.1 `staff-service` - nguồn sự thật về lịch trình

Đã có đầy đủ 3 tầng dữ liệu:

| Tầng | Bảng | Ý nghĩa |
|---|---|---|
| Ca làm việc | `work_shifts` | Định nghĩa ca: `CA-1` 08:00–12:00, `CA-2` 13:00–17:00… |
| Lịch lặp lại | `staff_recurring_schedules` | NV nào làm ca nào vào thứ mấy trong tuần |
| Ngoại lệ + nghỉ | `staff_schedule_exceptions`, `staff_absences` | Huỷ ca / thêm ca / nghỉ phép |

Tổng hợp thành lịch thực tế tại `StaffScheduleAggregationServiceImpl`:

```111:160:backend/services/staff-service/src/main/java/com/example/staff_service/service/StaffScheduleAggregationServiceImpl.java
    @Override
    public List<StaffAvailabilityResponse> findAvailableStaff(Instant startAt, Instant endAt) {
```

3 API public (`StaffScheduleAggregationController`):

- `GET /api/staff/{staffId}/schedules?from&to` → lịch đã tổng hợp của 1 NV
- `GET /api/schedules?from&to` → lịch đã tổng hợp của **cả xưởng**
- `GET /api/staff/availability?startAt&endAt` → **danh sách NV đang rảnh** trong khung giờ

> Lưu ý: `/api/staff/availability` chỉ kiểm tra **có phải ca làm việc hay không**, **KHÔNG** trừ các việc đã được giao/phân công. Đây là điểm mấu chốt.

### 2.2 `booking-service` - kiểm tra sức chứa (sweep-line)

Đây là phần **đáng chú ý nhất** trong hệ thống. Khi khách đặt lịch, booking-service:

1. Gọi `staff-service` `GET /internal/schedules` để lấy "nguồn cung" (supply) = các ca làm việc.
2. Dựng "nhu cầu" (demand) từ chuỗi dịch vụ khách chọn, mỗi dịch vụ có `requiredTechnicians`.
3. Chạy `CapacitySweepLineCalculator` để đảm bảo **demand ≤ supply** trên từng đoạn thời gian.

```37:46:backend/services/booking-service/src/main/java/com/example/booking_service/capacity/CapacitySweepLineCalculator.java
    public static CapacityCheckResult check(
```

**Nghĩa là:** khi *đặt lịch*, hệ thống **có** chặn trường hợp xưởng không đủ thợ. Rất tốt.

### 2.3 `work-order-service` - phân công thợ (rất mỏng)

Endpoint: `PATCH /api/work-order-service-lines/{serviceLineId}/assign` (`WorkOrderServiceLineController`)

Logic trong `WorkOrderServiceLineTransaction.assign()`:

```27:38:backend/services/work-order-service/src/main/java/com/example/work_order_service/service/WorkOrderServiceLineTransaction.java
    @Transactional
    public AssignedServiceLineResponse assign(UUID serviceLineId, UUID mechanicId) {
        WorkOrderServiceLine line = findLineForUpdate(serviceLineId);
        WorkOrder workOrder = findWorkOrderForUpdate(line);
        requireWorkOrderInProgress(workOrder);
        if (line.getStatus() != WorkOrderServiceStatus.APPROVED) {
            throw invalidTransition("Chỉ có thể phân công dòng dịch vụ đã được duyệt");
        }

        line.setAssignedTechId(mechanicId);
        return toResponse(serviceLineRepository.save(line));
    }
```

**Chỉ có 3 kiểm tra:**
1. Work Order phải `IN_PROGRESS`
2. Service line phải `APPROVED`
3. Nhân viên phải tồn tại & `isActive` (qua `StaffIntegrationService`)

**Không có:**
- ❌ Nhân viên có **đang trong ca làm việc** không?
- ❌ Nhân viên có **đang bận** (đã giao việc khác) không?
- ❌ `requiredTechs = 2` thì có gán đủ 2 thợ không? (hiện chỉ gán được **1 thợ / 1 dòng**)
- ❌ Ngày của phiếu có khớp ngày làm việc của NV không?

Tài liệu kiến trúc cũng xác nhận đây là **giới hạn đã biết**, không phải bug lọt:

```1044:1052:backend/services/work-order-service/PLAN.md
MVP:

Một Service Line
        ↓
Một Primary Mechanic
```

> *"Do not introduce scheduling rules."* - trong `backend/automotive-ai-context/SERVICES/work-order-service.md` dòng 130.

---

## 3. Những gì đã kiểm chứng thực tế (không phải đọc code suông)

Tôi đã tạo dữ liệu thật và gọi API thật.

### 3.1 ✅ Ca rảnh hoạt động đúng

`GET /api/staff/availability?startAt=2026-12-01T01:00:00Z&endAt=2026-12-01T05:00:00Z` (08:00–12:00 VN, thứ Hai 01/12):

```
NV-001   Tran Van Ky Thuat   ← ca sáng
NV-KT04  Pham Van Ky 04      ← ca hành 08:00-17:00
NV-KT05  Do Van Ky 05        ← ca sáng
NV-KT07  Ho Van Ky 07        ← ca sáng
NV-TV01  Vo Thi Tu Van 01    ← ca sáng
```

Đúng như thiết kế: NV chỉ làm ca chiều (KT03), ca tối (KT06) **không** xuất hiện.

### 3.2 ❌ Một thợ bị gán cho 2 phiếu cùng lúc - không bị chặn

Tôi gán `NV-KT01` vào **2 service line thuộc 2 phiếu khác nhau**, cả hai đều `IN_PROGRESS`:

```
92000000-...-0001  Thay loc dau & vong quay   APPROVED  → a2000000-...-0001 (NV-KT01)
f01dbd9a-...-165ea  Can bang nhanh xe          APPROVED  → a2000000-...-0001 (NV-KT01)
```

**Cả 2 lệnh đều trả HTTP 200.** Không có cảnh báo, không có lỗi 409.

### 3.3 ❌ Tư vấn viên (không phải thợ) cũng được gán - không bị chặn

Tôi gán `NV-TV01` (position = *"Tu van vien"*) vào một dòng dịch vụ:

```
f01dbd9a-...-165ea  Can bang nhanh xe  →  NV-TV01 (Tu van vien)
```

**HTTP 200.** Backend chỉ kiểm tra "nhân viên có hoạt động hay không", **không** kiểm tra chức vụ có phải kỹ thuật viên hay không.

### 3.4 ❌ Gán thợ ngoài ca làm việc - không bị chặn

Backend **không** hề gọi `staff-service` để tra lịch khi phân công. `StaffServiceClient` chỉ có 2 method:

```17:22:backend/services/work-order-service/src/main/java/com/example/work_order_service/integration/client/StaffServiceClient.java
    @GetMapping("/api/staff/{staffId}")
    ServiceApiResponse<StaffProfileContract> getStaffById(@PathVariable UUID staffId);

    @GetMapping("/api/staff/by-user/{userId}")
    ServiceApiResponse<StaffProfileContract> getStaffByUserId(@PathVariable UUID userId);
```

Không có `getGarageSchedule` / `getAvailability`. Nghĩa là **gán thợ đang nghỉ, đang ngoài ca, đang nghỉ phép** → vẫn OK.

---

## 4. Frontend: đã kết nối được gì

| Màn hình | Route | Trạng thái |
|---|---|---|
| Danh sách NV | `/admin/staff` | ✅ `AdminStaff.tsx` - CRUD đầy đủ |
| Lịch trình 1 NV | `/admin/staff/:staffId/schedule` | ✅ `AdminStaffSchedule.tsx` - lịch lặp lại, nghỉ, ngoại lệ, lịch tổng hợp |
| Lịch trình cả xưởng + tra cứu NV rảnh | `/admin/schedule` | ✅ `AdminScheduleBoard.tsx` - có ô "Tra cứu nhân viên rảnh" |
| Ca làm việc | `/admin/work-shifts` | ✅ `AdminWorkShifts.tsx` |
| **Phân công thợ trong phiếu** | `/admin/work-orders` → chi tiết phiếu | ⚠️ **Có, nhưng "mù"** |

### Vấn đề ở màn hình phân công

`AdminWorkOrderDetail.tsx` → `ServiceLineOps`:

```1449:1459:frontend/src/modules/admin/AdminWorkOrderDetail.tsx
  const mechanics = useMemo(
    () =>
      staff.filter(
        (s) =>
          !s.position ||
          MECHANIC_POSITION_KEYWORDS.some((kw) =>
            (s.position ?? "").toUpperCase().includes(kw),
          ),
      ),
    [staff],
  );
```

Dropdown chỉ liệt kê NV có chức vụ khớp từ khoá. **Không có:**
- ❌ Lọc theo ca làm việc của ngày sửa xe
- ❌ Cảnh báo "thợ này đang bận"
- ❌ Hiển thị workload hiện tại của thợ
- ❌ Tính `requiredTechs` (dòng cần 2 thợ → gán 2 người)

---

## 5. Khoảng trống cần vá (đề xuất)

### 5.1 Backend - `work-order-service`

**A. Thêm kiểm tra ca làm việc khi phân công** (ưu tiên cao, giá trị cao nhất)

Thêm vào `StaffServiceClient`:

```java
@GetMapping("/api/schedules")
ServiceApiResponse<List<StaffScheduleContract>> getGarageSchedule(@RequestParam String from, @RequestParam String to);
```

Rồi trong `WorkOrderServiceLineTransaction.assign()`:
1. Lấy `booking.startAt` / `endAt` của phiếu (qua `BookingClient` - `BookingContract` đã có sẵn `startAt`/`endAt`)
2. Gọi `staff-service` lấy lịch xưởng trong ngày đó
3. Nếu NV không có khoảng ca phủ hết `booking.startAt → booking.endAt` → trả `409 STAFF_SCHEDULE_CONFLICT`

**B. Chặn xung đột giờ (cùng 1 thợ, 2 phiếu chồng nhau)**

Thêm cột vào `work_order_services`:
```sql
ALTER TABLE work_order_services
  ADD COLUMN planned_start_at DATETIME NULL,
  ADD COLUMN planned_end_at   DATETIME NULL;
```
Khi phân công → set 2 cột này = khung giờ của phiếu.
Khi kiểm tra → query các dòng đang `APPROVED`/`IN_PROGRESS` có cùng `assigned_tech_id` và khoảng thời gian **chồng nhau** → trả `409`.

**C. Chặn gán người không phải kỹ thuật viên**

Thêm trường `is_mechanic` (hoặc `role_code`) vào `staff_members`, hoặc suy ra từ `position`. Rồi trong `StaffIntegrationService.requireActiveStaff()` kiểm tra thêm.

**D. Hỗ trợ nhiều thợ cho 1 dòng** (`requiredTechs > 1`)

Hiện schema là `assigned_tech_id` (1 thợ). Cần bảng con:
```sql
CREATE TABLE work_order_service_line_technicians (
  service_line_id VARCHAR(36) NOT NULL,
  staff_id        VARCHAR(36) NOT NULL,
  PRIMARY KEY (service_line_id, staff_id)
);
```

### 5.2 Frontend

- `AdminWorkOrderDetail.tsx`: thay dropdown tĩnh bằng danh sách NV **rảnh** trong khung giờ của phiếu, gọi `staffScheduleApi.findAvailableStaff(startAt, endAt)`; NV bận thì hiển thị nhưng disable kèm lý do.
- Thêm badge "TV đang gán: NV-KT01 (3 phiếu)" cạnh mỗi dòng.
- `AdminScheduleBoard.tsx`: thêm cột "Việc đang gán" để thấy workload.

### 5.3 Đồng bộ giữa các service

Hiện `booking-service` đã có `CapacitySweepLineCalculator` rất tốt. **Nên tái sử dụng** logic đó cho `work-order-service` thay vì viết mới - hoặc tốt hơn: **đưa `capacity` module xuống thành lib dùng chung**.

---

## 6. Dữ liệu demo đã tạo sẵn cho bạn

Script: **`scripts/seed-staff-schedule-demo.sql`** (idempotent, chạy lại nhiều lần được)

```bash
docker exec -i automotive-service-platform-mysql-1 mysql -uroot -pRoot@123456 \
  < scripts/seed-staff-schedule-demo.sql
```

### Đã tạo

**5 ca làm việc:**
| Mã | Ca | Giờ |
|---|---|---|
| `CA-SANG` | Ca sáng | 08:00–12:00 |
| `CA-CHIEU` | Ca chiều | 13:00–17:00 |
| `CA-TOI` | Ca tối | 17:00–21:00 |
| `CA-FULL` | Ca hành | 08:00–17:00 |
| `CA-NGHIA` | Ca nghỉ (tạm ngưng) | 09:00–18:00 |

*(đã bật lại `CA-2` cũ vốn đang tạm ngưng)*

**8 nhân viên** (`NV-KT01`…`NV-KT07` là thợ, `NV-TV01` là tư vấn viên):

| NV | Lịch trong tuần | Đặc biệt |
|---|---|---|
| NV-KT01 | Sáng T3/T5 + Chiều T4 + Tối T7/CN | **Có ngoại lệ huỷ ca sáng 02/12** |
| NV-KT02 | Sáng T2–T6 | **Nghỉ phép 01/12** |
| NV-KT03 | Chiều T2–T6 | Chỉ chiều |
| NV-KT04 | Hành T2–T7 | **Có ngoại lệ thêm ca tối 03/12** |
| NV-KT05 | Sáng T2/T3/T4 + Chiều T4/T5/T6 | **Nghỉ ốm 02/12** |
| NV-KT06 | Tối T2–T6 | Chỉ tối |
| NV-KT07 | Sáng T2/T3/T4 + Tối T5/T6 | **Có ca trống giữa trưa** |
| NV-TV01 | Sáng T2–T6 | *để kiểm tra dropdown lọc đúng* |

**8 tài khoản đăng nhập** (role `MECHANIC`, mật khẩu `Admin@123`):
`kt01` … `kt07` + `tv01` → email `kt01@autocare.vn` … `tv01@autocare.vn`

### Cách kiểm tra

| Việc | Cách làm |
|---|---|
| Xem lịch tổng hợp | `/admin/schedule` → chọn tuần 01/12–07/12/2026 |
| Tra cứu NV rảnh | `/admin/schedule` → nút "Tra cứu nhân viên rảnh" → 01/12 08:00–12:00 |
| Xem chi tiết 1 NV | `/admin/staff` → click `NV-KT01` → "Lịch trình" |
| Test phân công | `/admin/work-orders` → mở `WO-20261129-9004` (đang `IN_PROGRESS`, có 1 dòng `APPROVED`) → mục "Phân công kỹ thuật viên" |
| Đăng nhập làm thợ | `kt01` / `Admin@123` → `/admin/work-orders/mine` |

### Lưu ý về múi giờ
Server dùng `SCHEDULE_ZONE_ID=Asia/Ho_Chi_Minh`, MySQL chạy `SYSTEM` (UTC). Ca 08:00 VN được trả về frontend dạng `2026-12-01T01:00:00Z`. Đây là hành vi **đúng** - `AdminScheduleBoard` đã tự quy đổi sang giờ local khi hiển thị.

---

## 7. Đề xuất thứ tự ưu tiên

1. **Ưu tiên 1** - Chặn gán thợ ngoài ca làm việc (5.1-A) + cảnh báo bận (5.1-B).
   Đây là thứ bạn cần nhất: hiện tại hệ thống cho phép sắp xếp thợ vào ca họ **không đi làm**.
2. **Ưu tiên 2** - Chặn gán người không phải thợ (5.1-C). Rẻ, 1 field + 1 check.
3. **Ưu tiên 3** - Hỗ trợ nhiều thợ / `requiredTechs` (5.1-D + 5.2). Đây là thay đổi schema lớn nhất.
4. **Ưu tiên 4** - Frontend hiển thị workload + lọc NV rảnh (5.2).

> **Lưu ý về mô hình nghiệp vụ:** hiện tại `booking-service` coi sức chứa là **ước tính** ("đây là mô hình ước tính để đặt lịch, không phải cam kết… Việc phân công và lập kế hoạch sửa chữa thực tế thuộc quy trình Work Order"). Nếu bạn muốn `work-order-service` kiểm tra nghiêm ngặt, cần quyết định rõ: **lịch trình là ràng buộc cứng (hard constraint) hay chỉ là cảnh báo mềm (soft warning)?** Tôi khuyến nghị: **cứng với ca làm việc** (không thể gán thợ đang nghỉ), **mềm với xung đột giữa các phiếu** (cho phép gán nhưng cảnh báo), vì nếu cứng cả hai thì việc gán sẽ rất khó trong thực tế xưởng.
