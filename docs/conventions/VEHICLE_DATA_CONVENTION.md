# Quy ước dữ liệu xe: biển số, hãng, dòng xe

Áp dụng cho toàn hệ thống. Nguồn sự thật (single source of truth) là 3 file:

| Tầng | File | Vai trò |
|---|---|---|
| Frontend | `frontend/src/utils/vehicleData.ts` | Chuẩn hoá trước khi gửi API + hiển thị gợi ý |
| Customer/Vehicle | `customer-vehicle-service/.../common/VehicleDataNormalizer.java` | Chuẩn hoá khi lưu hồ sơ xe |
| Booking | `booking-service/.../common/LicensePlateNormalizer.java` | Chuẩn hoá biển số khi tạo lịch hẹn |

> Ba bản phải cho ra **cùng kết quả**. Sửa một nơi thì sửa cả ba và cập nhật test ở cả hai bên.

## 1. Biển số xe

### Định dạng chuẩn

```
SERIES-SERIAL
```

- `SERIES` = mã tỉnh (1–3 chữ số) + loại xe (1–2 chữ cái), có thể kèm 1 chữ số: `30A`, `29A1`, `51LD`
- Một dấu gạch nối duy nhất
- `SERIAL` = phần số hiệu, chỉ gồm chữ số, **giữ nguyên số 0 đứng đầu** (`80A-01234`)
- Toàn bộ viết **CHỮ HOA**

### Ví dụ

| Người dùng gõ | Lưu vào DB |
|---|---|
| `30A-12321` | `30A-12321` |
| `30A12312` | `30A-12312` |
| `30a123.45` | `30A-12345` |
| `30a 12345` | `30A-12345` |
| `30A-123.45` | `30A-12345` |
| `30A 123-45` | `30A-12345` |
| ` 51h-123.45 ` | `51H-12345` |

### Ngoại lệ

Biển **không khớp cấu trúc dân sự** (ngoại giao `T60-1234`, biển tạm, ký tự đặc biệt) → chỉ bỏ khoảng trắng thừa + uppercase, **giữ nguyên dấu phân cách gốc**. Không chặn người dùng.

### Tìm kiếm

Ô tìm kiếm cũng chuẩn hoá input trước khi `LIKE`, nên gõ `30a123` vẫn khớp bản ghi `30A-12345`.

## 2. Hãng xe (make) và dòng xe (model)

### Định dạng chuẩn: Title Case

- Viết hoa chữ cái đầu mỗi từ, còn lại viết thường
- Giữ nguyên gạch nối, mỗi vế viết hoa riêng
- **Không** viết hoa toàn bộ
- **Không** để nguyên chữ thường

### Ví dụ

| Người dùng gõ | Lưu vào DB |
|---|---|
| `toyota` / `TOYOTA` / `Toyota` | `Toyota` |
| `toyota camry` | `Toyota Camry` |
| `vios 1.5g` | `Vios 1.5G` |
| `mercedes-benz` | `Mercedes-Benz` |
| `bmw` | `BMW` |
| `mazda cx-5` | `Mazda CX-5` |
| `hyundai santafe` | `Hyundai Santafe` |
| `kia morning 1.25 at` | `Kia Morning 1.25 AT` |

### Ngoại lệ được giữ nguyên

1. **Tên thương hiệu có casing riêng**: `BMW`, `GMC`, `MG`, `VinFast`, `Mercedes-Benz`, `Land Rover`, `Rolls-Royce`, `Aston Martin`, `Alfa Romeo`
2. **Từ viết tắt toàn chữ cái**: `SUV`, `MPV`, `AT`, `MT`, `CVT`, `ABS`, `ESP`, `AWD`, `FWD`, `RWD`, `GT`, `AMG`, `EV`, `PHEV`, `HEV`, `VIN`
3. **Token có chữ số** = mã máy / mã dòng → uppercase toàn bộ, giữ số: `1.5G`, `2.0AT`, `CX-5`, `VF8`

Danh sách ngoại lệ nằm trong hằng `BRAND_CASING` và `ABBREVIATIONS` của hai file normalizer. Thêm thương hiệu mới thì thêm vào **cả hai**.

## 3. VIN

Bỏ mọi khoảng trắng, uppercase. Độ dài 17 ký tự do validation ở DTO (`VehicleCreateRequest`) kiểm tra, không phải normalizer.

## 4. Vì sao không đổi dữ liệu cũ

Cột `vehicles.license_plate` có index nhưng **không unique**, nên chuẩn hoá dữ liệu cũ có thể tạo ra hai hồ sơ trùng biển cho cùng một xe. Quyết định hiện tại:

- **Chỉ áp dụng cho dữ liệu nhập mới** (từ frontend và backend)
- Dữ liệu cũ giữ nguyên hình thức đã lưu
- Tìm kiếm đã được làm "mềm" (chuẩn hoá input) nên vẫn tra ra được bản ghi cũ

Khi cần dọn dẹp, viết migration riêng có bước **báo cáo các cặp trùng trước khi UPDATE**, và xử lý gộp hồ sơ thủ công.

## 5. Điểm áp dụng

### Backend

| File | Xử lý |
|---|---|
| `VehicleServiceImpl#createVehicle` | biển số, make, model, VIN |
| `VehicleServiceImpl#updateVehicle` | biển số, make, model, VIN |
| `VehicleServiceImpl#getVehicles` | chuẩn hoá tham số lọc `licensePlate` |
| `BookingTransactionServiceImpl` | `licensePlateSnapshot` |
| `StaffBookingTransactionServiceImpl` | chuẩn hoá tham số tìm kiếm biển số |

### Frontend

| File | Xử lý |
|---|---|
| `AddVehicleModal` | payload tạo/sửa xe + `onBlur` chuẩn hoá ô biển số |
| `CreateBookingModal` | payload lịch hẹn + `onBlur` |
| `BookingPage` | payload đặt lịch của khách + `onBlur` |
| `InlineBookingForm` | payload đặt lịch qua chat AI |

### Không áp dụng (cố ý)

`inventory-service` dùng `VehicleKeyNormalizer` để chuẩn hoá **key bảng giá** (`TOYOTA` → `TOYOTA`, uppercase, `ALL` cho rỗng). Đây là **khoá kỹ thuật**, không phải dữ liệu hiển thị — khác mục đích, giữ nguyên.

`AdminWorkOrderDetail` uppercase `make`/`model` để so khớp key bảng giá — cũng là so khớp kỹ thuật, đúng như hiện tại.

## 6. Test

| Tầng | File |
|---|---|
| Backend | `customer-vehicle-service/src/test/.../common/VehicleDataNormalizerTest.java` (29 case) |
| Frontend | Typecheck qua `npx tsc --noEmit`; case thủ công ở mục 1 và 2 |

Thêm case mới: thêm vào `@CsvSource` của test backend, và nếu áp dụng được cho frontend thì kiểm tra lại bằng script.
