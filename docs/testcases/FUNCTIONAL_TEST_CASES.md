# Bộ testcase chức năng – Automotive Service Platform

## 0. Quy ước

- **Phạm vi:** chỉ testcase chức năng/nghiệp vụ. Không có UI/UX, performance, penetration test.
  Các case kiểm tra quyền truy cập chỉ ở mức "hành vi nghiệp vụ của mô hình permission"
  (trả 401/403 đúng), không phải kiểm thử bảo mật chuyên sâu.
- **Môi trường:** docker compose local, dữ liệu seed Flyway, mỗi service có DB riêng.
- **Ưu tiên:** P1 = luồng nghiệp vụ chính (money/state), P2 = nhánh quan trọng, P3 = edge case.
- **Cột `Các bước / Dữ liệu`** bao gồm cả tiền điều kiện (dựng dữ liệu trước bằng API hoặc seed).
- Mã lỗi nghiệp vụ tham chiếu `ErrorCode` của từng service (ví dụ `6001`, `6102`, `1403`).

---

## 1. Xác thực & Tài khoản (user-service)

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| AUTH-01 | Đăng nhập bằng username | `POST /api/auth/login` với username + mật khẩu đúng | 200, có `accessToken` và `refreshToken` | P1 |
| AUTH-02 | Đăng nhập bằng email | Như trên nhưng truyền email vào trường `username` | 200, đăng nhập thành công | P1 |
| AUTH-03 | Sai mật khẩu | Mật khẩu sai | 401, không cấp token | P1 |
| AUTH-04 | Tài khoản đã bị soft-delete | Xoá user bằng `DELETE /api/users/{id}` rồi đăng nhập lại | 401 (không tìm thấy user) | P2 |
| AUTH-05 | Tài khoản `isActive=false` | Vô hiệu hoá user rồi đăng nhập | 401 | P2 |
| AUTH-06 | Đăng ký thành công | `POST /api/auth/register` dữ liệu hợp lệ | 201, trả access + refresh token, user được gán role `CUSTOMER` | P1 |
| AUTH-07 | Đăng ký – role do client gửi lên bị bỏ qua | Gửi payload có trường role/roleIds = ADMIN | User tạo ra vẫn chỉ có `CUSTOMER` | P1 |
| AUTH-08 | Đăng ký trùng username | Username đã tồn tại | 4xx `UserAlreadyExistsException` | P1 |
| AUTH-09 | Đăng ký trùng email | Email đã tồn tại | 4xx `UserEmailAlreadyExistsException` | P1 |
| AUTH-10 | Đăng ký trùng email của user đã soft-delete | Xoá user A, đăng ký với email của A | Bị từ chối (unique tính cả bản ghi soft-delete) | P2 |
| AUTH-11 | Đăng ký trùng số điện thoại | Phone đã tồn tại | 4xx `UserPhoneAlreadyExistsException` | P2 |
| AUTH-12 | Nhiều user không có phone | Tạo 2 user với `phone = null` | Cả hai đều thành công (unique cho phép nhiều NULL) | P2 |
| AUTH-13 | Refresh token hợp lệ | `POST /api/auth/refresh-token` với raw token còn hạn | 200, trả access token mới | P1 |
| AUTH-14 | Refresh token không tồn tại | Raw token rác | Lỗi "Refresh don't exist" | P2 |
| AUTH-15 | Refresh token đã revoke | Logout rồi refresh lại | Lỗi "Refresh token revoked" | P1 |
| AUTH-16 | Refresh token hết hạn | Chờ/chỉnh TTL hết hạn | Lỗi, không cấp access token mới | P2 |
| AUTH-17 | Logout thu hồi toàn bộ refresh token | Đăng nhập 2 thiết bị, logout ở 1 | Refresh token của cả 2 thiết bị bị revoke, `GET` lại bằng refresh cũ đều lỗi | P1 |
| AUTH-18 | Nội dung access token | Decode JWT sau khi login | Có claim `authorities`, `userId` (chuỗi UUID), `sub` = username | P2 |

## 2. User / Role / Permission (user-service)

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| USR-01 | Tạo user có role | `POST /api/users` với `roleIds` hợp lệ (caller là ADMIN) | 201, user có đúng role | P1 |
| USR-02 | Tạo user kèm role ADMIN khi caller không phải ADMIN | Caller có `USER_CREATE` nhưng không có `ROLE_ADMIN` | Lỗi `UNAUTHORIZED` "Không có quyền gán role ADMIN" | P1 |
| USR-03 | Admin tạo user có role ADMIN | Caller có `ROLE_ADMIN` | Thành công | P2 |
| USR-04 | Cập nhật user – đổi email sang email đã dùng | `PUT /api/users/{id}` với email của user khác | Lỗi trùng email | P1 |
| USR-05 | Cập nhật user – giữ nguyên email hiện tại | Gửi lại đúng email cũ | Thành công (loại trừ chính mình khi check unique) | P1 |
| USR-06 | Gán role qua endpoint chuyên dụng | `POST /api/users/{id}/roles` | Thành công, guard escalation vẫn áp dụng | P1 |
| USR-07 | Gỡ role không thuộc user | `DELETE /api/users/{id}/roles/{roleId}` với role chưa gán | 404 `RoleNotFoundException` | P2 |
| USR-08 | Xoá user (soft delete) | `DELETE /api/users/{id}` | 204, `deleted_at` có giá trị, `is_active=false` | P1 |
| USR-09 | Xoá user hai lần | Gọi lại cùng id | Idempotent, không lỗi, không ghi đè lần xoá đầu | P2 |
| USR-10 | Tái sử dụng username/email sau khi xoá | Tạo user mới cùng username/email của user đã xoá | Bị từ chối | P2 |
| USR-11 | `GET /api/users/me` | Caller đã đăng nhập | 200, đúng hồ sơ của mình, không thể truyền id người khác | P1 |
| USR-12 | Danh sách user có phân trang | `GET /api/users?page=0&size=5&sortBy=createdAt&sortDirection=DESC` | Trả đúng trang, đúng thứ tự | P2 |
| USR-13 | User đã soft-delete không xuất hiện trong danh sách | Xoá user rồi list | Không có user đó (do `@SQLRestriction`) | P2 |
| ROLE-01 | CRUD role | Tạo → sửa → xoá role | Thành công ở từng bước | P1 |
| ROLE-02 | Gán permission cho role | `POST /api/roles/{id}/permissions` với set permission id | Role trả về có đủ permission | P1 |
| ROLE-03 | Gỡ permission khỏi role | `DELETE /api/roles/{id}/permissions/{permissionId}` | Permission bị gỡ | P1 |
| ROLE-04 | Role đã xoá mềm | Xoá role rồi `GET /api/roles` | Không còn xuất hiện | P2 |
| PERM-01 | CRUD permission | Tạo → sửa → xoá permission | Thành công | P2 |
| PERM-02 | Gọi API không có authority | Dùng token CUSTOMER gọi `GET /api/users` | 403, body envelope chuẩn, code `1403` | P1 |

## 3. Staff & Lịch làm việc (staff-service)

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| STF-01 | Tạo hồ sơ nhân viên | `POST /api/staff` dữ liệu hợp lệ | 201, trả hồ sơ | P1 |
| STF-02 | Tìm kiếm nhân viên | `GET /api/staff?keyword=...&isActive=true` | Chỉ trả bản ghi khớp | P2 |
| STF-03 | Lấy theo userId | `GET /api/staff/by-user/{userId}` | Trả đúng hồ sơ staff liên kết | P1 |
| STF-04 | Cập nhật hồ sơ | `PUT /api/staff/{id}` | Dữ liệu đổi đúng | P1 |
| STF-05 | Bật/tắt hoạt động | `PATCH /api/staff/{id}/is-active` | `isActive` đổi theo request | P1 |
| STF-06 | Xoá nhân viên | `DELETE /api/staff/{id}` | 204 | P2 |
| SHIFT-01 | Tạo ca làm việc | `POST /api/work-shifts` (giờ bắt đầu/kết thúc) | 201 | P1 |
| SHIFT-02 | Danh sách ca mặc định sắp theo startTime ASC | `GET /api/work-shifts` | Thứ tự tăng dần theo giờ bắt đầu | P3 |
| SHIFT-03 | Sửa ca & bật/tắt | `PUT`, `PATCH /is-active` | Cập nhật đúng | P2 |
| SHIFT-04 | Xoá ca đang được dùng trong lịch | `DELETE /api/work-shifts/{id}` | Theo ràng buộc nghiệp vụ (từ chối hoặc xoá mềm) – ghi nhận hành vi thực tế | P2 |
| REC-01 | Thay lịch định kỳ | `PUT /api/staff/{id}/recurring-schedules` với danh sách mới | Danh sách cũ bị thay toàn bộ bằng danh sách mới | P1 |
| REC-02 | Đọc lịch định kỳ | `GET /api/staff/{id}/recurring-schedules` | Trả đúng các dòng đã lưu | P2 |
| EXC-01 | Tạo ngoại lệ lịch | `POST /api/staff/{id}/schedule-exceptions` trong khoảng from..to | 201, hiện trong `GET` cùng khoảng | P1 |
| EXC-02 | Ngoại lệ ảnh hưởng lịch tổng hợp | Tạo ngoại lệ nghỉ trong một ngày rồi `GET /api/staff/{id}/schedules` | Ngày đó không còn ca làm việc | P1 |
| EXC-03 | Sửa/xoá ngoại lệ | `PUT`, `DELETE` | Cập nhật/xoá đúng | P2 |
| ABS-01 | Ghi nhận khoảng nghỉ | `POST /api/staff/{id}/absences` | 201, hiện trong `GET` theo khoảng thời gian | P1 |
| ABS-02 | Nghỉ phép làm giảm supply của booking | Tạo absence trùng khung giờ, kiểm tra capacity | Slot không còn khả dụng hoặc availability giảm tương ứng | P1 |
| ABS-03 | Sửa/xoá khoảng nghỉ | `PUT`, `DELETE` | Cập nhật/xoá đúng | P2 |
| AGG-01 | Lịch tổng hợp toàn gara | `GET /api/schedules?from&to` | Trả lịch đã gộp định kỳ + ngoại lệ + nghỉ phép cho từng nhân viên | P1 |
| AGG-02 | Lịch của 1 nhân viên | `GET /api/staff/{id}/schedules?from&to` | Đúng nhân viên, đúng khoảng ngày | P1 |
| AGG-03 | Nhân viên rảnh theo khung giờ | `GET /api/staff/availability?startAt&endAt` | Chỉ trả nhân viên có ca phủ khung giờ | P1 |
| AGG-04 | Khoảng ngày không hợp lệ | `from > to` | 4xx | P2 |

## 4. Khách hàng & Xe (customer-vehicle-service)

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| CUS-01 | Tạo khách hàng | `POST /api/customers` | 201 | P1 |
| CUS-02 | Tìm kiếm khách hàng | keyword + `isActive` | Lọc đúng | P2 |
| CUS-03 | Hai khách dùng chung số điện thoại | Tạo 2 khách cùng phone | Cho phép (phone/email không unique) | P2 |
| CUS-04 | Cập nhật khách hàng | `PUT /api/customers/{id}` | Dữ liệu đổi đúng | P1 |
| CUS-05 | Xoá khách hàng | `DELETE /api/customers/{id}` | 204, soft delete | P2 |
| CUS-06 | `/api/customers/me` với token đã liên kết | Khách CUSTOMER có customer profile | 200, trả đúng hồ sơ | P1 |
| CUS-07 | `/api/customers/me` khi chưa liên kết customer | Token hợp lệ nhưng không có customer row | 403 | P1 |
| CUS-08 | `/api/customers/me` với token không có claim `userId` | Token cũ | 403 (fail closed) | P2 |
| VEH-01 | Tạo xe gắn khách hàng | `POST /api/vehicles` với customerId | 201, xe thuộc khách đó | P1 |
| VEH-02 | Tìm xe theo biển số | `GET /api/vehicles?licensePlate=51a-123.45` (khác hoa thường) | Tìm được | P2 |
| VEH-03 | Tìm xe theo keyword | keyword khớp VIN/hãng/dòng xe | Tìm được | P2 |
| VEH-04 | Cập nhật / xoá xe | `PUT`, `DELETE` | Đúng hành vi | P2 |
| HIST-01 | Thêm lịch sử bảo dưỡng cho xe | `POST /api/vehicles/{vehicleId}/service-history` | 201 | P1 |
| HIST-02 | Xem lịch sử theo xe | `GET /api/vehicles/{vehicleId}/service-history` | Trả đúng các dòng của xe, mặc định `serviceDate` DESC | P1 |
| HIST-03 | Xem lịch sử theo khách | `GET /api/customers/{customerId}/service-history` | Gộp mọi xe của khách đó | P1 |
| HIST-04 | Khách xem lịch sử của chính mình | `GET /api/service-history/me` | Chỉ dữ liệu của mình | P1 |
| HIST-05 | Khách xem xe của người khác | `GET /api/vehicles/{vehicleId}/service-history` của xe người khác | 404 `VehicleNotFoundException` (không phải 403) | P1 |
| HIST-06 | Lịch sử không có update/delete | Thử `PUT`/`DELETE` trên bảng lịch sử | 405/không tồn tại endpoint (giữ nguyên dữ liệu để audit) | P3 |
| HIST-07 | `customerId` không tồn tại | Gọi `GET /api/customers/{uuid-ngẫu-nhiên}/service-history` bằng tài khoản staff | 200 với trang rỗng (không phải 404) | P3 |
| EVT-01 | Đăng ký user tạo customer profile tự động | `POST /api/auth/register` rồi kiểm tra customer-vehicle DB | Có customer mới liên kết `user_id`, active | P1 |
| EVT-02 | Trùng email/phone với khách nhập tay | Có customer thủ công email X, đăng ký user email X | Customer cũ chuyển inactive, tạo customer mới active liên kết user | P1 |
| EVT-03 | Khách inactive trong danh sách | `GET /api/customers` không filter | Vẫn hiển thị khách inactive | P2 |
| EVT-04 | Khách inactive khi filter `isActive=true` | `GET /api/customers?isActive=true` | Không hiển thị khách inactive | P2 |

## 5. Kho & Danh mục (inventory-service)

### 5.1 Danh mục dịch vụ, BOM, giá theo xe

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| SVC-01 | Xem danh mục công khai | Không token: `GET /api/services`, `GET /api/services/{id}`, `/bom`, `/api/service-categories` | 200, trả dữ liệu | P1 |
| SVC-02 | Tạo dịch vụ | `POST /api/services` | 201 | P1 |
| SVC-03 | Trùng mã dịch vụ | Tạo dịch vụ với code đã tồn tại | 400 | P1 |
| SVC-04 | Nhóm dịch vụ không tồn tại | Tạo với categoryId rác | 400 | P2 |
| SVC-05 | Cập nhật dịch vụ | `PUT /api/services/{id}` | Cập nhật đúng | P1 |
| SVC-06 | Xoá dịch vụ đang được sử dụng | Dịch vụ đã nằm trong booking/work order | 400 "dịch vụ đang được sử dụng" | P1 |
| SVC-07 | Xoá dịch vụ không được dùng | Xoá dịch vụ mới tạo | 204 | P2 |
| SVC-08 | Tham số sắp xếp không hợp lệ | `sortBy=abc` | Lỗi 400 từ `PageableFactory` | P2 |
| SVC-09 | Phân trang vượt giới hạn | `size=500` | 400 (size tối đa 100) | P3 |
| BOM-01 | Thêm phụ tùng vào BOM | `POST /api/services/{id}/bom` | 201 | P1 |
| BOM-02 | Trùng phụ tùng trong BOM | Thêm cùng part 2 lần | 400 | P2 |
| BOM-03 | Sửa dòng BOM | `PUT /api/services/{id}/bom/{bomId}` | Cập nhật đúng | P2 |
| BOM-04 | Xoá dòng BOM | `DELETE` | 204 | P2 |
| BOM-05 | BOM theo hãng/dòng xe | `GET /api/services/{id}/bom?brand=toyota&model=camry` | Trả dòng đúng xe hoặc fallback `ALL` | P1 |
| PRC-01 | Tạo cấu hình giá theo xe | `PUT /api/services/{id}/pricings` | Lưu và trả về | P1 |
| PRC-02 | Cập nhật đè cấu hình đã có | Upsert cùng brand/model | Không tạo bản ghi trùng | P2 |
| PRC-03 | Xoá cấu hình giá | `DELETE /api/services/{id}/pricings/{pricingId}` | 204 | P2 |
| PRC-04 | Fallback giá: exact brand/model | Có cấu hình TOYOTA/CAMRY | Quote trả giá chính xác của cấu hình đó | P1 |
| PRC-05 | Fallback giá: brand/ALL | Chỉ có TOYOTA/ALL | Quote TOYOTA/CAMRY dùng TOYOTA/ALL | P1 |
| PRC-06 | Fallback cuối: base_labor_price | Không có cấu hình nào | Dùng `base_labor_price` và duration mặc định | P1 |
| PRC-07 | Chuẩn hoá brand/model | Truyền `"  toyota "` / rỗng | Trim + uppercase, rỗng thành `ALL` | P2 |
| PRC-08 | Quote kèm tồn kho khả dụng | `GET /api/services/{id}/quote` | Mỗi part có số lượng tồn khả dụng hiện tại | P2 |

### 5.2 Phụ tùng & tương thích

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| PART-01 | Xem phụ tùng công khai | Không token: `GET /api/parts`, `/{id}`, `/{id}/compatibilities` | 200 | P1 |
| PART-02 | Tạo phụ tùng | `POST /api/parts` | 201, tồn kho và giá vốn khởi tạo = 0 | P1 |
| PART-03 | Trùng SKU | Tạo với SKU đã tồn tại | 400 | P1 |
| PART-04 | Cập nhật phụ tùng | `PUT /api/parts/{id}` | Không đổi tồn kho qua API này | P1 |
| PART-05 | Vô hiệu hoá phụ tùng | `DELETE /api/parts/{id}` | 204, `isActive=false`, giữ lịch sử kho | P1 |
| PART-06 | Lọc tồn kho thấp | `GET /api/parts?lowStockOnly=true` | Chỉ trả phụ tùng dưới ngưỡng | P2 |
| PART-07 | Thêm dòng xe tương thích | `POST /api/parts/{id}/compatibilities` | 201 | P2 |
| PART-08 | Trùng dòng xe tương thích | Thêm 2 lần cùng brand/model | 400 | P2 |
| PART-09 | Xoá dòng xe tương thích | `DELETE /api/parts/{id}/compatibilities/{cid}` | 204 | P2 |

### 5.3 Tồn kho (reserve / issue / release)

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| STK-01 | Giữ chỗ đủ tồn | Part onHand=10, reserved=0, reserve 3 | reserved=3, ghi ledger `RESERVE` | P1 |
| STK-02 | Giữ chỗ vượt tồn khả dụng | reserve 5 khi available = onHand - reserved = 2 | Lỗi `InsufficientStockException`, reserved không đổi | P1 |
| STK-03 | Giữ chỗ phụ tùng ngừng hoạt động | Part `isActive=false` | 400 | P2 |
| STK-04 | Gộp dòng trùng partId | Request có 2 dòng cùng part (2 + 3) | Gộp thành 1 giao dịch 5, khoá theo thứ tự id (không deadlock) | P2 |
| STK-05 | Xuất kho hợp lệ | issue 2 với reservation còn 3 | onHand −2, reserved −2, ledger `EXPORT` | P1 |
| STK-06 | Xuất kho vượt phần giữ chỗ | issue 4 khi outstanding = 3 | Lỗi `ReservationNotFoundException` | P1 |
| STK-07 | Xuất kho khi onHand không đủ | onHand thấp hơn lượng issue | Lỗi `InsufficientStockException` | P2 |
| STK-08 | Giải phóng giữ chỗ | release 2 | reserved −2, ledger `RELEASE`, onHand không đổi | P1 |
| STK-09 | Giải phóng vượt phần giữ chỗ | release nhiều hơn outstanding | Lỗi | P2 |
| STK-10 | Idempotency key trùng, cùng nội dung | Gọi lại issue với cùng key và cùng tham số | Trả lại transaction cũ, không tạo bản ghi mới | P1 |
| STK-11 | Idempotency key trùng, khác nội dung | Cùng key nhưng khác part/số lượng/reference | 400 "Idempotency key was reused for a different stock command" | P1 |
| STK-12 | Idempotent command nhiều phụ tùng | 1 key + 2 part | 400 (idempotent command chỉ nhận 1 part) | P3 |

### 5.4 Nhà cung cấp & Đơn nhập hàng

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| SUP-01 | CRUD nhà cung cấp | Tạo → sửa → xoá | Thành công | P2 |
| SUP-02 | Xoá nhà cung cấp đang có đơn nhập | Supplier đã gắn PO | 400 "đang được sử dụng" | P2 |
| PO-01 | Tạo đơn nhập hàng | `POST /api/purchase-orders` kèm items | 201, trạng thái `DRAFT`, `totalAmount` = tổng dòng | P1 |
| PO-02 | Tạo đơn trùng mã | Code đã tồn tại | 400 | P1 |
| PO-03 | Tạo đơn với phụ tùng lặp | 2 dòng cùng partId | 400 | P1 |
| PO-04 | Tạo đơn với nhà cung cấp inactive | Supplier `isActive=false` | 400 | P2 |
| PO-05 | Sửa đơn DRAFT | `PUT` khi DRAFT | Cập nhật, dòng hàng cũ bị thay toàn bộ | P1 |
| PO-06 | Sửa đơn không phải DRAFT | `PUT` khi APPROVED | 4xx | P1 |
| PO-07 | Duyệt đơn DRAFT có hàng | `POST /{id}/approve` | Trạng thái `APPROVED` | P1 |
| PO-08 | Duyệt đơn rỗng | Đơn không có dòng hàng | Lỗi `PURCHASE_ORDER_EMPTY` | P2 |
| PO-09 | Duyệt đơn đã duyệt | Gọi approve lần 2 | Lỗi trạng thái | P2 |
| PO-10 | Nhập kho đơn APPROVED | `POST /{id}/complete` | `onHand` tăng, `costPrice` = bình quân gia quyền mới, mỗi mặt hàng 1 dòng ledger `IMPORT`, trạng thái `RECEIVED`, có `receivedAt` | P1 |
| PO-11 | Nhập kho đơn DRAFT | `POST /{id}/complete` khi DRAFT | Lỗi trạng thái | P1 |
| PO-12 | Giá vốn bình quân chính xác | onHand=10, cost=100; nhập 10 với giá 200 | costPrice mới = 150.00 | P1 |
| PO-13 | Hủy đơn DRAFT | `POST /{id}/cancel` | `CANCELED` | P1 |
| PO-14 | Hủy đơn APPROVED | `POST /{id}/cancel` | `CANCELED` | P2 |
| PO-15 | Hủy đơn đã nhập kho | `POST /{id}/cancel` khi RECEIVED | Lỗi trạng thái | P1 |
| PO-16 | Tìm đơn theo keyword/trạng thái/nhà cung cấp | `GET /api/purchase-orders?...` | Lọc đúng | P2 |
| LEDGER-01 | Sổ kho ghi mọi biến động | Sau reserve/issue/release/import, `GET /api/inventory-transactions` | Có đủ bản ghi, đúng `type`, `referenceType`, `referenceId` | P1 |
| LEDGER-02 | Lọc sổ kho theo thời gian | `fromDate`/`toDate` | Chỉ trả bản ghi trong khoảng | P2 |

### 5.5 API nội bộ (service-to-service)

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| INT-01 | Service token hợp lệ gọi `/internal/parts/issue` | Token có `INTERNAL_PART_STOCK_WRITE` | 200, trả đúng 1 giao dịch kho | P1 |
| INT-02 | Thiếu authority | Token khách hàng | 403 | P1 |
| INT-03 | Lệnh kho thiếu dữ liệu | `quantity = 0` hoặc thiếu `idempotencyKey` | 400 | P2 |
| INT-04 | `/internal/services/{id}` trả snapshot danh mục | booking-service gọi | Trả `duration_minutes`, `required_techs`, `is_active` | P1 |
| INT-05 | `/internal/services/{id}/quote` | work-order-service gọi với brand/model | Trả giá, duration, requiredTechs, BOM, tồn kho | P1 |

## 6. Đặt lịch hẹn (booking-service)

### 6.1 Khách tự đặt

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| BC-01 | Đặt lịch thành công | `POST /api/bookings` với startAt tương lai, serviceIds hợp lệ | 201, trạng thái `CONFIRMED`, lưu snapshot tên/thời lượng/số thợ của từng dịch vụ, có status history đầu tiên, publish `BookingCreated` | P1 |
| BC-02 | Đặt lịch quá khứ | `startAt` < now | 4xx `INVALID_BOOKING_TIME` | P1 |
| BC-03 | Không đủ sức chứa kỹ thuật viên | Đặt vào giờ đã kín thợ | 4xx `INSUFFICIENT_TECHNICIAN_CAPACITY`, **không** tạo booking | P1 |
| BC-04 | Danh sách dịch vụ rỗng | `serviceIds=[]` | 400 | P2 |
| BC-05 | Dịch vụ trùng trong danh sách | `serviceIds=[A,A]` | 400 | P2 |
| BC-06 | Dịch vụ không tồn tại | serviceId rác | 4xx | P2 |
| BC-07 | Inventory Service không khả dụng | Tắt inventory | Lỗi integration unavailable (không coi như supply = 0 / không tự từ chối) | P1 |
| BC-08 | customerId lấy từ token | Gửi payload có customerId của người khác | Bị bỏ qua, booking vẫn thuộc khách đang đăng nhập | P1 |
| BC-09 | Danh sách lịch của tôi | `GET /api/bookings/me` | Chỉ booking của mình, thứ tự `startAt` giảm dần | P1 |
| BC-10 | Xem chi tiết lịch của người khác | `GET /api/bookings/{id}` của khách khác | 404 `BOOKING_NOT_FOUND` | P1 |
| BC-11 | Hủy lịch CONFIRMED tương lai | `POST /{id}/cancel` | `CANCELLED`, `cancelledAt` có giá trị, có status history, publish `BookingCanceled` | P1 |
| BC-12 | Hủy lặp lại | Gọi cancel lần 2 | Idempotent: trả nguyên trạng thái `CANCELLED`, không tạo history trùng | P1 |
| BC-13 | Hủy sau giờ hẹn | `startAt` đã qua | 4xx `INVALID_BOOKING_STATUS_TRANSITION` | P1 |
| BC-14 | Khách hủy lịch đã CHECKED_IN | Booking đã tiếp nhận xe | 4xx | P1 |
| BC-15 | Đổi lịch sang giờ trống | `PATCH /{id}/reschedule` | `startAt/endAt` mới, giữ nguyên snapshot dịch vụ | P1 |
| BC-16 | Đổi lịch sang giờ không đủ sức chứa | Chọn giờ kín | 4xx, lịch cũ giữ nguyên | P1 |
| BC-17 | Đổi lịch sang đúng giờ cũ | `startAt` không đổi | Trả nguyên booking, không đổi dữ liệu | P2 |
| BC-18 | Đổi lịch sang quá khứ | `startAt` < now | 4xx | P2 |
| BC-19 | Đổi lịch booking đã hủy | Booking `CANCELLED` | 4xx | P1 |
| BC-20 | Không thể đọc lịch của người khác qua reschedule | Gọi reschedule id của người khác | 404 | P1 |

### 6.2 Tìm khung giờ trống

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| AVA-01 | Trả các slot khả dụng | `GET /api/bookings/availability?from&to&serviceIds` | Danh sách slot đủ sức chứa theo bước 30 phút | P1 |
| AVA-02 | Bỏ qua slot trong quá khứ | Hôm nay, đầu ngày | Slot đã qua không xuất hiện | P1 |
| AVA-03 | `from > to` | Tham số sai | 4xx `INVALID_BOOKING_TIME` | P2 |
| AVA-04 | Khoảng ngày vượt giới hạn | Hơn 14 ngày | 4xx "không được vượt quá 14 ngày" | P2 |
| AVA-05 | Đã có booking thì slot biến mất | Đặt hết công suất 1 khung giờ rồi tìm lại | Slot đó không còn | P1 |
| AVA-06 | Slot bị tính theo nhiều dịch vụ nối tiếp | 3 dịch vụ 30/60/30 phút | end của slot = start + 120 phút | P2 |

### 6.3 Nhân viên xử lý lịch hẹn

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| BS-01 | Nhân viên tạo lịch kênh ONLINE | `POST /api/staff/bookings` với `source=ONLINE` | 4xx "chỉ tạo kênh PHONE hoặc WALK_IN" | P1 |
| BS-02 | Tạo lịch WALK_IN lùi 10 phút | `startAt = now - 10m` | Thành công (dung sai 15 phút) | P1 |
| BS-03 | Tạo lịch WALK_IN lùi 20 phút | `startAt = now - 20m` | 4xx | P2 |
| BS-04 | Tạo lịch PHONE ở quá khứ | `startAt < now` | 4xx | P1 |
| BS-05 | Tạo lịch hộ khách không active | customerId inactive/không tồn tại | 4xx | P2 |
| BS-06 | Tìm kiếm lịch hẹn | Lọc status/source/customer/plate/from-to + page/size/newestFirst | Kết quả đúng filter, đúng thứ tự | P1 |
| BS-07 | `from > to` khi tìm kiếm | Staff search | 4xx "to phải sau hoặc bằng from" | P2 |
| BS-08 | `size` vượt 100 | `size=500` | Bị giới hạn còn 100 | P3 |
| BS-09 | Nhân viên hủy lịch của khách | `POST /{id}/cancel` | `CANCELLED`, reason mặc định `STAFF_BOOKING_CANCELLED` | P1 |
| BS-10 | Nhân viên hủy lịch đã CHECKED_IN | Booking đã tiếp nhận xe | Được phép đóng lịch | P1 |
| BS-11 | Nhân viên đổi lịch | `PATCH /{id}/reschedule` | Cập nhật giờ, kiểm tra capacity | P1 |
| BS-12 | Check-in đúng ngày hẹn | `POST /{id}/check-in` với vehicleId khớp biển số | `CHECKED_IN`, `checkedInAt` được ghi, publish `VehicleCheckedIn`, có history `STAFF_CHECK_IN` | P1 |
| BS-13 | Check-in khác ngày hẹn | Booking ngày mai | 4xx `CHECK_IN_REQUIREMENTS_NOT_MET` "Chỉ tiếp nhận trong ngày hẹn" | P1 |
| BS-14 | Check-in không truyền vehicleId | Booking chưa gắn xe | 4xx "Cần xác minh và liên kết xe chính thức" | P1 |
| BS-15 | Check-in biển số không khớp xe | vehicleId của xe khác biển số | 4xx `VEHICLE_PLATE_MISMATCH` | P1 |
| BS-16 | Gắn xe thứ hai cho booking đã có xe | Booking đã gắn xe A, check-in với xe B | 4xx `VEHICLE_ALREADY_LINKED` | P2 |
| BS-17 | Check-in lặp lại (idempotent) | Gọi lại khi đã `CHECKED_IN` | Không lỗi, publish lại `VehicleCheckedIn` | P2 |
| BS-18 | Đánh dấu NO_SHOW trước giờ hẹn | `PATCH /{id}/status` NO_SHOW khi chưa tới giờ | 4xx | P1 |
| BS-19 | Đánh dấu NO_SHOW sau giờ hẹn | Đã quá giờ, booking CONFIRMED chưa check-in | `NO_SHOW` | P1 |
| BS-20 | Đặt trạng thái FULFILLED trực tiếp | `PATCH /{id}/status` FULFILLED | 4xx "tự đóng khi phiếu sửa chữa hoàn tất thanh toán" | P1 |
| BS-21 | Đặt trạng thái CANCELLED trực tiếp | `PATCH /{id}/status` CANCELLED | 4xx "Dùng endpoint hủy lịch hẹn" | P2 |
| BS-22 | Booking đã CHECKED_IN thì không NO_SHOW được | Gọi NO_SHOW khi `checkedInAt != null` | 4xx | P2 |

### 6.4 Thuật toán sức chứa (Sweep Line)

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| CAP-01 | Ca chồng lấn của cùng nhân viên không bị đếm 2 lần | NV1 có 08:00-10:00 và 09:00-12:00 | Supply 09:00-10:00 = 1 nhân viên | P1 |
| CAP-02 | Ca tiếp giáp được gộp | 08:00-12:00 và 12:00-17:00 | Supply liên tục 08:00-17:00 | P2 |
| CAP-03 | Cắt supply theo cửa sổ kiểm tra | Booking 09:30-11:00, ca 09:00-12:00 | Chỉ tính 09:30-11:00 | P2 |
| CAP-04 | Booking cũ bắt đầu trước cửa sổ vẫn chiếm nhân lực | Booking cũ 08:15-09:45, cửa sổ mới 08:30-09:30 | Demand đoạn 08:30-09:30 tính đủ từ chuỗi dựng từ 08:15 | P1 |
| CAP-05 | Booking cũ nhiều dịch vụ có demand khác nhau | 08:15-08:45 cần 1, 08:45-09:45 cần 3 | Tính đúng từng đoạn, không lấy max/min cho toàn booking | P1 |
| CAP-06 | Gộp delta cùng timestamp | 08:30 có demand −1 và +3, supply −1 và +1 | demandDelta=+2, supplyDelta=0, không báo thiếu giả | P1 |
| CAP-07 | Khoảng nửa mở [start, end) | Ca kết thúc 08:00, ca khác bắt đầu 08:00 | Không chồng lấn, không đếm trùng | P2 |
| CAP-08 | Chỉ tính booking CONFIRMED/CHECKED_IN | Có booking CANCELLED cùng giờ | Booking huỷ không chiếm sức chứa | P1 |
| CAP-09 | Thiếu tại một đoạn thì từ chối toàn bộ | Thiếu ở 08:15-08:30, đủ các đoạn khác | Booking bị từ chối, không ghi dữ liệu | P1 |
| CAP-10 | Booking qua nửa đêm | 23:30 hôm nay, dịch vụ 120 phút | Lấy đủ lịch nhân viên của cả 2 ngày | P2 |
| CAP-11 | Hai request đặt đồng thời | Bắn song song 2 request cùng slot còn đúng 1 suất | Chỉ 1 request thành công (day lock + transaction), request kia bị từ chối | P1 |
| CAP-12 | Không có sự kiện trong đoạn | Timeline chỉ có 2 timestamp | Giá trị supply/demand giữ nguyên suốt đoạn giữa | P3 |

### 6.5 Sự kiện & đồng bộ

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| BEVT-01 | Work Order đóng → booking FULFILLED | Phát `WorkOrderClosed` cho booking `CHECKED_IN` | Booking thành `FULFILLED`, có history `WORK_ORDER_CLOSED` | P1 |
| BEVT-02 | Work Order đóng nhưng booking đang CONFIRMED | Booking chưa check-in | Bỏ qua, không đóng nhầm | P2 |
| BEVT-03 | Work Order đóng nhưng booking gắn work order khác | workOrderId không khớp | Bỏ qua + log cảnh báo | P2 |
| BEVT-04 | Work Order đóng lặp lại | Event lặp | Lần 2 bỏ qua, không đổi trạng thái | P2 |
| BEVT-05 | Work Order huỷ → booking CANCELLED | `WorkOrderCanceled` cho booking CHECKED_IN | Booking `CANCELLED`, có `cancelledAt`, history ghi reason | P1 |
| BEVT-06 | Work Order huỷ khi booking CONFIRMED | Booking chưa check-in | Cũng chuyển `CANCELLED` | P2 |
| BEVT-07 | Work Order huỷ khi booking đã FULFILLED | Booking đã đóng | Bỏ qua | P2 |
| BEVT-08 | Event trùng eventId | Gửi 2 lần cùng `eventId` | Chỉ xử lý 1 lần (inbox `processed_events`) | P1 |
| BEVT-09 | Event cũ không có bookingId | Payload thiếu `bookingId` | Tra ngược qua `bookings.work_order_id`, vẫn hủy đúng booking | P2 |
| BEVT-10 | Event thiếu dữ liệu bắt buộc | Không có `eventId`/`workOrderId` | Lỗi `IllegalArgumentException`, message không được ack | P3 |
| BEVT-11 | Huỷ booking trả lại sức chứa | Huỷ booking rồi tìm availability cùng khung giờ | Slot xuất hiện trở lại | P1 |

## 7. Phiếu sửa chữa (work-order-service)

### 7.1 Tạo phiếu & chẩn đoán

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| WO-01 | Tạo Work Order từ booking đã check-in | `POST /api/work-orders` với bookingId, customerId, vehicleId, odometer | 201, trạng thái `CREATED`, lưu `bookingId`, có status history | P1 |
| WO-02 | Tạo trùng bookingId (idempotent) | Gọi lại cùng bookingId | 200, trả Work Order đã có, không tạo bản ghi mới | P1 |
| WO-03 | Booking chưa check-in | Booking còn CONFIRMED | 4xx | P1 |
| WO-04 | Thiếu odometer | Request không có odometer / odometer âm | 400 (`6000`) | P1 |
| WO-05 | Khách/xe không tồn tại | customerId/vehicleId rác | 404 (`6201`/`6301`/`6302`) | P2 |
| WO-06 | Service tích hợp không khả dụng | Tắt customer-vehicle | 503 (`6501`) | P2 |
| WO-07 | Bắt đầu chẩn đoán | `POST /{id}/start-diagnosis` khi `CREATED` | `DIAGNOSING`, có history | P1 |
| WO-08 | Bắt đầu chẩn đoán lần 2 | Gọi lại khi đã `DIAGNOSING` | 409 (`6002`) | P1 |
| WO-09 | Bắt đầu chẩn đoán trên phiếu đã huỷ | `CANCELED` | 409 | P2 |

### 7.2 Estimate – tạo, thêm dòng, gửi duyệt

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| EST-01 | Tạo báo giá ban đầu | `POST /{id}/estimates` type `INITIAL` khi WO `DIAGNOSING` | 201, `DRAFT`, có code sinh tự động | P1 |
| EST-02 | Tạo báo giá ban đầu khi WO `CREATED` | Chưa chẩn đoán | 409 với message "Chỉ tạo khi DIAGNOSING" | P1 |
| EST-03 | Tạo báo giá bổ sung | Type `SUPPLEMENTARY` khi WO `IN_PROGRESS` | 201 `DRAFT` | P1 |
| EST-04 | Báo giá bổ sung khi WO `PENDING_APPROVAL` | Sai trạng thái | 409 | P1 |
| EST-05 | Thêm dịch vụ vào báo giá DRAFT | `POST /api/estimates/{id}/services` | 201, snapshot tên/thời lượng/requiredTechs/giá; part lines từ BOM ở `PENDING` | P1 |
| EST-06 | Thêm dịch vụ với `customUnitPrice` | Truyền giá tuỳ chỉnh | Dòng dịch vụ dùng giá đó thay giá quote | P1 |
| EST-07 | Tắt tự động bung BOM | `autoExpandBom=false` | Không sinh part line từ BOM | P2 |
| EST-08 | Thêm dịch vụ vào báo giá đã gửi duyệt | Estimate `PENDING_APPROVAL` | 409 `ESTIMATE_NOT_EDITABLE` | P1 |
| EST-09 | Thêm phụ tùng thủ công | `POST /{id}/parts` | 201, snapshot SKU/tên/đơn vị/giá, `requestedQuantity` đúng | P1 |
| EST-10 | Thêm phụ tùng số lượng <= 0 | `quantity = 0` | 400 | P2 |
| EST-11 | Xoá dịch vụ khỏi báo giá | `DELETE /{id}/services/{lineId}` | Dòng dịch vụ và các part line sinh từ BOM của nó bị xoá, part thủ công còn lại | P1 |
| EST-12 | Xoá phụ tùng | `DELETE /{id}/parts/{lineId}` | 204, tổng tiền tính lại | P1 |
| EST-13 | Xoá khi báo giá đã có quyết định | Estimate `APPROVED` | 409 | P1 |
| EST-14 | Xoá dòng không thuộc báo giá | lineId của estimate khác | 404 | P2 |
| EST-15 | Tổng tiền tự tính lại | Thêm/xoá dòng | `totalLaborAmount`, `totalPartsAmount`, `totalAmount` cập nhật đúng | P1 |
| EST-16 | Gửi báo giá ban đầu | `POST /{id}/submit` | Estimate `PENDING_APPROVAL`, WO `DIAGNOSING → PENDING_APPROVAL`, có history | P1 |
| EST-17 | Gửi báo giá bổ sung | WO đang `IN_PROGRESS` | Estimate `PENDING_APPROVAL`, WO vẫn `IN_PROGRESS` | P1 |
| EST-18 | Gửi báo giá đã gửi | Gọi submit lần 2 | 409 | P2 |
| EST-19 | Gửi báo giá khi WO sai trạng thái | WO `IN_PROGRESS` với estimate INITIAL | 409 | P2 |
| EST-20 | Danh sách báo giá của phiếu | `GET /{id}/estimates` | SUPPLEMENTARY đứng trước INITIAL, trong nhóm thì mới nhất trước | P2 |
| EST-21 | Lấy chi tiết báo giá | `GET /api/estimates/{id}` | Đủ service lines + part lines | P1 |
| EST-22 | Xoá cả báo giá DRAFT | `DELETE /api/estimates/{id}` | 204, xoá luôn dòng con | P1 |
| EST-23 | Xoá báo giá đã duyệt | Estimate `APPROVED` | 409 | P1 |
| EST-24 | Xoá báo giá ban đầu khi WO đã IN_PROGRESS | WO đã sửa xe | 409 với message giải thích | P1 |
| EST-25 | Xoá báo giá có phụ tùng đang giữ chỗ | Part `RESERVED` | Gửi `PartsReleaseRequested` cho các dòng còn giữ chỗ trước khi xoá | P1 |

### 7.3 Estimate – quyết định của khách

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| DEC-01 | Duyệt toàn bộ hạng mục | `PATCH /api/estimates/{id}/decision` tất cả APPROVED | Estimate `APPROVED` | P1 |
| DEC-02 | Duyệt một phần | 1 APPROVED + 1 REJECTED | Estimate `PARTIALLY_APPROVED`, các dòng đúng trạng thái | P1 |
| DEC-03 | Từ chối toàn bộ | Tất cả REJECTED | Estimate `REJECTED` | P1 |
| DEC-04 | Từ chối toàn bộ báo giá ban đ���u | Như DEC-03, type INITIAL | WO `CANCELED`, publish `WorkOrderCanceled`, giải phóng phụ tùng đang giữ | P1 |
| DEC-05 | Từ chối toàn bộ báo giá bổ sung | Type SUPPLEMENTARY | WO giữ `IN_PROGRESS` | P1 |
| DEC-06 | Hạng mục bị lặp trong request | Cùng itemId xuất hiện 2 lần | 400 "Hạng mục bị lặp trong quyết định" | P2 |
| DEC-07 | Hạng mục không thuộc báo giá | itemId lạ | 404 (`6103`/`6104`) | P2 |
| DEC-08 | Quyết định khác quyết định cũ | Dòng đã APPROVED, gửi REJECTED | 409 `ESTIMATE_ITEM_DECISION_CONFLICT` | P2 |
| DEC-09 | Báo giá không ở PENDING_APPROVAL | Estimate `DRAFT` | 409 `ESTIMATE_NOT_EDITABLE` | P1 |
| DEC-10 | Còn hạng mục chưa quyết định | Chỉ quyết 1 trong 2 item | Estimate vẫn `PENDING_APPROVAL` | P1 |
| DEC-11 | Duyệt ban đầu, không có phụ tùng | Tất cả service APPROVED, không có part APPROVED | WO `PENDING_APPROVAL → IN_PROGRESS` ngay | P1 |
| DEC-12 | Duyệt ban đầu, có phụ tùng | Có part APPROVED | Publish `PartsReservationRequested`, WO chờ kết quả (chưa IN_PROGRESS) | P1 |
| DEC-13 | Khách duyệt qua cổng self-service | `GET /api/estimates/me`, `PATCH /me/{id}/decision` | Chỉ báo giá của chính mình; báo giá người khác → 404/403 | P1 |
| DEC-14 | Báo giá đã quyết định không được sửa tiếp | Thêm dòng sau khi APPROVED | 409 | P2 |

### 7.4 Giữ chỗ phụ tùng (event)

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| RSV-01 | Nhận `PartsReserved` | Inventory giữ chỗ thành công | Part line `RESERVED`, `reservedQuantity` = requested, WO `PENDING_APPROVAL → IN_PROGRESS` | P1 |
| RSV-02 | Nhận `PartsReserved` khi phiếu đã bị huỷ | WO `CANCELED` | Không chuyển IN_PROGRESS, publish `PartsReleaseRequested` để Inventory nhả hàng | P1 |
| RSV-03 | Nhận `PartsReservationFailed` | Không đủ tồn | Part line `FAILED`, `reservedQuantity = 0`, WO không tự sang IN_PROGRESS | P1 |
| RSV-04 | Event lặp | Gửi 2 lần cùng event | Không nhân đôi số lượng, không lỗi | P2 |
| RSV-05 | Kết quả cho báo giá chưa duyệt | Estimate chưa APPROVED | Lỗi xử lý event (message không hợp lệ) | P3 |
| RSV-06 | Kết quả cho part line sai part/số lượng | catalogPartId không khớp | Lỗi xử lý event | P3 |
| RSV-07 | Failure cũ đến sau khi đã reserved | Part đã RESERVED, nhận FAILED | Bỏ qua (stale), giữ RESERVED | P3 |

### 7.5 Huỷ & xoá phiếu

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| WC-01 | Huỷ phiếu ở CREATED | `POST /{id}/cancel` | `CANCELED`, có history | P1 |
| WC-02 | Huỷ phiếu ở DIAGNOSING / PENDING_APPROVAL | Như trên | `CANCELED` | P1 |
| WC-03 | Huỷ phiếu IN_PROGRESS | Đang sửa xe | 409 (`6002`) | P1 |
| WC-04 | Huỷ phiếu còn reservation | Part đang RESERVED | Sau commit publish `PartsReleaseRequested`, Inventory nhả hàng | P1 |
| WC-05 | Xoá phiếu CREATED | `DELETE /api/work-orders/{id}` | 204 | P1 |
| WC-06 | Xoá phiếu IN_PROGRESS | Đã sửa xe | 409 (`6005`) | P1 |
| WC-07 | Xoá phiếu giải phóng phụ tùng | Phiếu có part giữ chỗ | Gửi yêu cầu nhả, dữ liệu kho không bị treo | P2 |

### 7.6 Hoàn thành phiếu

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| CM-01 | Hoàn thành khi mọi service line COMPLETED/REJECTED và part line đã quyết định | `POST /{id}/complete` | WO sang `PENDING_PAYMENT`, có history `IN_PROGRESS → PENDING_PAYMENT`, publish `WorkOrderCompleted` sau commit | P1 |
| CM-02 | Còn service line APPROVED | Chưa làm xong 1 dòng | 409 "Tất cả Service Line cần thực hiện phải COMPLETED" | P1 |
| CM-03 | Còn part line PENDING/APPROVED | Chưa có kết quả reservation | 409 | P1 |
| CM-04 | Phiếu không phải IN_PROGRESS | `PENDING_APPROVAL` | 409 | P1 |
| CM-05 | Service line COMPLETED nhưng chưa gán thợ | Không có technician gán | 409, message liệt kê tên các dòng thiếu thợ | P1 |
| CM-06 | `complete-force` đóng nốt các dòng | Có dòng APPROVED, IN_PROGRESS, PENDING | APPROVED/IN_PROGRESS → COMPLETED; PENDING → REJECTED (không tính tiền) | P1 |
| CM-07 | `complete-force` bỏ qua kiểm tra gán thợ | Có dòng COMPLETED chưa gán thợ | Vẫn thành công | P2 |
| CM-08 | `complete-force` xử lý part line | Part PENDING/APPROVED | Chuyển REJECTED, phần đang giữ được nhả | P1 |
| CM-09 | Nội dung event hoàn thành | Đọc `WorkOrderCompletedEvent` | Chỉ gồm service COMPLETED và part có `issuedQuantity > 0`, giá là snapshot, tổng = dịch vụ + phụ tùng đã xuất | P1 |
| CM-10 | Hoàn thành giải phóng reservation thừa | Còn giữ chỗ chưa xuất | Publish release, Inventory nhả đúng số còn lại | P1 |

### 7.7 Phân công & tiến độ service line

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| SL-01 | Phân công đúng số thợ | Dòng `requiredTechs=2`, gán 2 thợ | Thành công, thợ đầu tiên là `isPrimary`, `assignedTechId` = thợ chính, lưu `plannedStartAt/EndAt` | P1 |
| SL-02 | Phân công thiếu thợ | requiredTechs=2, gán 1 | 409 `INSUFFICIENT_TECHNICIANS` | P1 |
| SL-03 | Phân công thừa thợ | requiredTechs=1, gán 2 | 409 | P1 |
| SL-04 | Thợ bị lặp trong danh sách | `[A, A]` | 409 `DUPLICATE_TECHNICIAN_ASSIGNMENT` | P2 |
| SL-05 | Danh sách thợ rỗng | `[]` | 409 "Cần ít nhất một kỹ thuật viên" | P2 |
| SL-06 | Thợ không active | Staff đã nghỉ | 4xx | P1 |
| SL-07 | Thợ ngoài ca làm việc | Khung giờ dòng nằm ngoài ca | 409 (`6110`/`6111`) | P1 |
| SL-08 | Thợ đang bận phiếu khác | Trùng giờ với assignment khác | 409 | P1 |
| SL-09 | Phân công lại thay thế nhóm cũ | Gán lại với danh sách khác | Nhóm cũ bị xoá hoàn toàn | P1 |
| SL-10 | Phân công dòng chưa APPROVED | Dòng `PENDING` | 409 | P1 |
| SL-11 | Phân công khi WO không IN_PROGRESS | `PENDING_APPROVAL` | 409 | P1 |
| SL-12 | Danh sách thợ khả dụng | `GET /{serviceLineId}/available-mechanics` | Trả mọi thợ kèm cờ rảnh/bận theo khung giờ dòng | P2 |
| SL-13 | Tải công việc theo khoảng thời gian | `GET /api/work-order-service-lines/workload?from&to` | Trả assignment APPROVED/IN_PROGRESS chồng lấn, nhóm theo thợ | P2 |
| SL-14 | Workload vượt 31 ngày | from, to cách 40 ngày | 400 | P2 |
| SL-15 | Workload `from >= to` | from = to | 400 | P2 |
| SL-16 | Danh sách dòng được giao cho tôi | `GET /api/work-order-service-lines/me` | Chỉ dòng gán cho chính mình, lọc được theo status | P1 |
| SL-17 | Bắt đầu dòng dịch vụ | Thợ được giao: `POST /{id}/start` | `APPROVED → IN_PROGRESS` | P1 |
| SL-18 | Thợ khác bắt đầu dòng | Không phải thợ được giao | 401/403 `UNAUTHORIZED` | P1 |
| SL-19 | Bắt đầu dòng không APPROVED | Dòng đã IN_PROGRESS | 409 | P1 |
| SL-20 | Hoàn thành dòng | Thợ được giao: `POST /{id}/complete` | `COMPLETED`, `completedAt` được ghi | P1 |
| SL-21 | Hoàn thành dòng chưa bắt đầu | Dòng APPROVED | 409 | P1 |
| SL-22 | `complete-force` từ APPROVED | Advisor có quyền | `COMPLETED` | P1 |
| SL-23 | `complete-force` khi WO không IN_PROGRESS | | 409 | P2 |

### 7.8 Xuất / nhả phụ tùng

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| PT-01 | Xuất phụ tùng hợp lệ | `POST /{woId}/parts/{lineId}/issue` qty ≤ còn giữ chỗ | `issuedQuantity` tăng, Inventory ghi `EXPORT` và giảm tồn | P1 |
| PT-02 | Xuất vượt phần còn giữ chỗ | qty > remaining | 400, message nêu đã giữ chỗ/đã xuất/đã nhả | P1 |
| PT-03 | Xuất khi WO không IN_PROGRESS | `PENDING_PAYMENT` | 409 | P1 |
| PT-04 | Xuất khi báo giá chưa duyệt | Estimate `PENDING_APPROVAL` | 409 | P1 |
| PT-05 | Xuất khi part chưa được reserve | Status `PENDING` | 409 `PART_RESERVATION_NOT_FOUND` | P1 |
| PT-06 | Nhả phụ tùng | `POST /{lineId}/release` | `releasedQuantity` tăng, Inventory ghi `RELEASE` | P1 |
| PT-07 | Nhả khi đã nhả hết | remaining = 0 | 409 "đã được nhả hết về kho" | P2 |
| PT-08 | Inventory trả lỗi 4xx | Mock Feign trả 400 | 400 `INVALID_REQUEST` | P1 |
| PT-09 | Inventory down | Mock timeout/500 | 503 `INTEGRATION_SERVICE_UNAVAILABLE` | P1 |
| PT-10 | Inventory trả kết quả không khớp | partId/referenceId/type/quantity sai | 503 "trả về kết quả không hợp lệ", dòng phụ tùng không bị cộng | P1 |
| PT-11 | Nhả hết → trạng thái dòng đúng | Đã nhả hết, chưa xuất | Status `RETURNED` | P1 |
| PT-12 | Xuất hết → trạng thái `ISSUED` | reserved = issued | Status `ISSUED` | P1 |

### 7.9 Tra cứu, quyền và phản hồi

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| WOQ-01 | Lọc phiếu theo trạng thái/khách/xe/booking/thợ/thời gian | `GET /api/work-orders?...` | Kết quả đúng điều kiện | P1 |
| WOQ-02 | Phân trang | page=0, size=20 | Đúng metadata trang | P2 |
| WOQ-03 | `size > 100` | size=500 | 400 | P3 |
| WOQ-04 | Khách hàng gọi API phiếu sửa chữa | Token CUSTOMER | 403, code `1403` | P1 |
| WOQ-05 | Kỹ thuật viên xem phiếu không được giao | Token MECHANIC | 403 hoặc dữ liệu không nhạy cảm theo thiết kế - ghi nhận hành vi thực tế | P2 |
| FB-01 | Khách gửi đánh giá phiếu đã CLOSED | `POST /api/work-orders/{id}/feedback` | 201 | P1 |
| FB-02 | Đánh giá phiếu chưa CLOSED | Đang `PENDING_PAYMENT` | 4xx | P1 |
| FB-03 | Đánh giá 2 lần cùng phiếu | Gửi lại | 4xx | P1 |
| FB-04 | Danh sách phiếu có thể đánh giá | `GET /api/work-orders/me/feedback-eligible` | Chỉ phiếu CLOSED của mình, chưa đánh giá | P1 |
| FB-05 | Quản trị danh sách đánh giá | `GET /api/admin/work-order-feedbacks?rating=5` | Có điểm trung bình và phân bố sao | P2 |
| FB-06 | Xoá đánh giá | `DELETE /api/admin/work-order-feedbacks/{id}` | 200, khách đánh giá lại được | P2 |
| FB-07 | Xoá đánh giá không tồn tại | id rác | 404 `6004` | P2 |
| FB-08 | Tóm tắt đánh giá trang chủ | `GET /api/work-orders/reviews/summary` không token | 200, chỉ dữ liệu công khai | P2 |

## 8. Hoá đơn & Thanh toán (billing-service)

### 8.1 Tạo hoá đơn

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| INV-01 | Tự tạo hoá đơn khi nhận `WorkOrderCompleted` | Kafka gửi event | Hoá đơn `UNPAID`, items khớp snapshot event, `grandTotal` = labor + parts | P1 |
| INV-02 | Event hoàn thành lặp | Gửi 2 lần cùng eventId | Chỉ 1 hoá đơn (inbox + unique workOrderId) | P1 |
| INV-03 | Tạo hoá đơn thủ công từ phiếu `PENDING_PAYMENT` | `POST /api/invoices/from-work-order/{workOrderId}` | 200, chỉ tính service `COMPLETED` và part có `issuedQuantity > 0` | P1 |
| INV-04 | Tạo hoá đơn từ phiếu chưa `PENDING_PAYMENT` | Phiếu đang `IN_PROGRESS` | 4xx `WORK_ORDER_NOT_BILLABLE` | P1 |
| INV-05 | Tạo lại hoá đơn cho cùng phiếu | Gọi 2 lần | Lần 2 trả hoá đơn hiện có (idempotent), không tạo bản ghi mới | P1 |
| INV-06 | Phiếu không có hạng mục được tính tiền | Mọi dòng bị từ chối | 4xx "không có hạng mục được tính phí" | P1 |
| INV-07 | Bỏ qua báo giá chưa duyệt | Có estimate `PENDING_APPROVAL` | Các dòng của nó không vào hoá đơn | P1 |
| INV-08 | Chỉ tính phụ tùng đã xuất | Part requested 5, issued 2 | Hoá đơn tính 2 | P1 |
| INV-09 | Làm tròn tiền | Giá lẻ nhiều chữ số thập phân | Mỗi dòng và tổng làm tròn 2 số HALF_UP | P2 |

### 8.2 Tra cứu hoá đơn

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| INVQ-01 | Tìm hoá đơn theo trạng thái/khách/ngày | `GET /api/invoices?...` | Lọc đúng, phân trang | P1 |
| INVQ-02 | `size > 100` | size=500 | 400 | P3 |
| INVQ-03 | Chi tiết hoá đơn | `GET /api/invoices/{id}` | Có items và danh sách payment | P1 |
| INVQ-04 | Khách xem hoá đơn của mình | `GET /api/invoices/me` | Chỉ hoá đơn thuộc customer của token | P1 |
| INVQ-05 | Khách xem hoá đơn người khác | `GET /api/invoices/me/{id}` của người khác | 404/403 | P1 |
| INVQ-06 | Token không có claim userId | Token cũ | Lỗi unauthorized | P2 |

### 8.3 Chiết khấu & huỷ hoá đơn

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| DIS-01 | Áp chiết khấu khi chưa thanh toán | `PATCH /{id}/discount` 50.000 | `grandTotal = subtotal + tax − 50.000` | P1 |
| DIS-02 | Chiết khấu vượt tổng tiền | discount > subtotal + tax | 400 `INVALID_DISCOUNT` | P1 |
| DIS-03 | Chiết khấu âm | discount = −1 | 400 | P1 |
| DIS-04 | Chiết khấu khi đã thanh toán một phần | paidAmount > 0 | 400 `INVOICE_NOT_EDITABLE` | P1 |
| DIS-05 | Chiết khấu kèm ghi chú | Có `note` | Note được lưu vào hoá đơn | P2 |
| VOID-01 | Huỷ hoá đơn chưa thanh toán | `POST /{id}/void` | `VOID`, có `voidedAt`, `voidReason`, outbox `InvoiceVoidedEvent` | P1 |
| VOID-02 | Huỷ hoá đơn đã huỷ | Gọi lần 2 | Idempotent, trả nguyên hoá đơn | P1 |
| VOID-03 | Huỷ hoá đơn đã có thanh toán | paidAmount > 0 | 400 `INVOICE_NOT_EDITABLE` | P1 |

### 8.4 Thanh toán

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| PAY-01 | Thanh toán một phần | `POST /api/payments` amount < còn nợ | Payment `SUCCEEDED`, hoá đơn `PARTIALLY_PAID`, `paidAmount` cộng đúng | P1 |
| PAY-02 | Thanh toán đủ | amount = grandTotal − paidAmount | Hoá đơn `PAID`, `paidAt` được ghi, outbox `PaymentCompletedEvent` | P1 |
| PAY-03 | Thanh toán vượt số dư | amount lớn hơn còn nợ | 400 `PAYMENT_EXCEEDS_BALANCE` | P1 |
| PAY-04 | Số tiền <= 0 | amount = 0 | 400 `INVALID_PAYMENT_AMOUNT` | P1 |
| PAY-05 | Idempotency key trùng | Gọi lại cùng key | Trả payment cũ, `paidAmount` không cộng lần 2 | P1 |
| PAY-06 | Hai request song song | 2 request cùng hoá đơn, mỗi request bằng toàn bộ dư nợ | Chỉ 1 thành công (FOR UPDATE), request còn lại bị chặn / vượt số dư | P1 |
| PAY-07 | Thanh toán hoá đơn đã PAID | | 400 `INVOICE_NOT_EDITABLE` | P1 |
| PAY-08 | Thanh toán hoá đơn VOID | | 400 | P1 |
| PAY-09 | Hoá đơn không tồn tại | invoiceId rác | 404 `INVOICE_NOT_FOUND` | P2 |
| PAY-10 | Nhiều phương thức | CASH, BANK_TRANSFER, CARD | Lưu đúng `paymentMethod` và `transactionRef` | P2 |
| PAY-11 | Nhiều lần thanh toán | 2 lần cộng dồn = grandTotal | Lần cuối chuyển `PAID` | P1 |

### 8.5 Hoàn tiền

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| RF-01 | Hoàn tiền giao dịch thành công | `POST /api/payments/{id}/refund` | Payment `REFUNDED`, có `refundedAt` + reason, `paidAmount` trừ đúng | P1 |
| RF-02 | Hoàn tiền khi hoá đơn từng PAID | Sau refund paidAmount < total | Hoá đơn về `PARTIALLY_PAID`, `paidAt = null`, outbox `PaymentRefundedEvent` | P1 |
| RF-03 | Hoàn tiền khoản duy nhất | Sau refund paidAmount = 0 | Hoá đơn về `UNPAID` | P1 |
| RF-04 | Hoàn tiền payment đã refund | Gọi lần 2 | 400 `PAYMENT_NOT_REFUNDABLE` | P1 |
| RF-05 | Hoàn tiền payment không tồn tại | id rác | 404 | P2 |

### 8.6 Outbox / Inbox

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| OBX-01 | Poller gửi event PENDING | Kafka hoạt động | Outbox `SENT`, có `sentAt`, message có header `X-Event-Id` | P1 |
| OBX-02 | Kafka tạm ngắt | Tắt broker khi đã ghi outbox | `retry_count` tăng, `next_retry_at` theo exponential backoff, không mất event | P1 |
| OBX-03 | Kafka bật lại | Sau retry | Event được gửi thành công | P1 |
| OBX-04 | Vượt số lần retry | > 10 lần | Outbox chuyển `FAILED`, có log cảnh báo | P2 |
| OBX-05 | Nhiều instance cùng poll | Chạy 2 instance | `SKIP LOCKED` đảm bảo mỗi event chỉ gửi 1 lần | P1 |
| OBX-06 | Thứ tự event cùng Work Order | 2 event cùng aggregate_id | Partition key = aggregate_id giữ đúng thứ tự | P2 |
| IBX-01 | Inbox chống xử lý trùng | Gửi lặp event | Chỉ xử lý nghiệp vụ 1 lần | P1 |
| IBX-02 | Nghiệp vụ lỗi thì rollback cả inbox | Event gây exception | `processed_events` cũng rollback, Kafka retry lại được | P1 |
| IBX-03 | Dọn inbox cũ | Job dọn dữ liệu > 30 ngày | Bản ghi cũ bị xoá, bản ghi mới còn | P3 |

### 8.7 Sự kiện từ Work Order

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| WEV-01 | `WorkOrderCanceled` với hoá đơn UNPAID | paidAmount = 0 | Hoá đơn `VOID`, có reason từ event, outbox `InvoiceVoided` | P1 |
| WEV-02 | `WorkOrderCanceled` với hoá đơn đã thanh toán | paidAmount > 0 | Giữ nguyên, không huỷ | P1 |
| WEV-03 | `WorkOrderCanceled` không có hoá đơn | | Bỏ qua không lỗi | P2 |
| WEV-04 | `WorkOrderCanceled` với hoá đơn đã VOID | | Bỏ qua | P2 |
| WEV-05 | `PaymentCompleted` đóng phiếu | billing phát event | work-order-service chuyển phiếu sang `CLOSED`, publish `WorkOrderClosed` | P1 |
| WEV-06 | `PaymentRefunded` | work-order-service nhận | Phiếu không còn ở trạng thái CLOSED như mong đợi – ghi nhận hành vi thực tế của handler | P2 |

### 8.8 Báo cáo doanh thu

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| RPT-01 | Tổng quan doanh thu | `GET /api/reports/revenue/overview` | gross/net, đã thu, công nợ, giá trị đơn trung bình, tỉ lệ công lao động/phụ tùng | P1 |
| RPT-02 | Mặc định khoảng thời gian | Không truyền from/to | Từ đầu tháng hiện tại đến hết ngày mai (Asia/Ho_Chi_Minh) | P1 |
| RPT-03 | `from > to` | | 400 "from phải nhỏ hơn hoặc bằng to" | P2 |
| RPT-04 | Doanh thu theo kỳ | granularity DAY/WEEK/MONTH/YEAR | Số nhóm tương ứng, tổng khớp overview | P1 |
| RPT-05 | Doanh thu theo dịch vụ/phụ tùng | itemType SERVICE / PART / bỏ trống | Đúng tập dữ liệu | P1 |
| RPT-06 | Doanh thu theo nhóm dịch vụ | `by-category` | Nhóm dịch vụ lấy từ inventory, phụ tùng gom nhóm riêng | P2 |
| RPT-07 | Phân bổ thanh toán | `payments/breakdown` | Tổng theo từng phương thức khớp tổng payment, kèm phần đã hoàn | P1 |
| RPT-08 | Hoá đơn VOID không tính vào doanh thu | Tạo + void hoá đơn | Số liệu báo cáo không đổi | P1 |

## 9. Thông báo (notification-service)

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| NOT-01 | Danh sách thông báo của tôi | `GET /api/notifications/me` | Chỉ của mình, mới nhất trước | P1 |
| NOT-02 | Lọc chưa đọc / theo loại | `isRead=false`, `category=...` | Lọc đúng | P2 |
| NOT-03 | Đếm chưa đọc | `GET /me/unread-count` | Khớp số thông báo chưa đọc | P1 |
| NOT-04 | Đánh dấu đã đọc | `PATCH /{id}/read` | `isRead=true`, unread-count giảm 1 | P1 |
| NOT-05 | Đánh dấu thông báo của người khác | id của user khác | 4xx, không thay đổi dữ liệu | P1 |
| NOT-06 | Đọc tất cả | `PATCH /me/read-all` | Trả số lượng đã cập nhật, unread = 0 | P2 |
| NOT-07 | Nhận realtime qua SSE | Mở `GET /api/notifications/stream` rồi tạo thông báo | Client nhận event ngay | P1 |
| NOT-08 | Gửi thông báo thủ công | `POST /api/notifications/send` với quyền `NOTIFICATION_SEND` | Tạo thông báo cho người nhận | P2 |
| NOT-09 | Sự kiện nghiệp vụ sinh thông báo | BookingConfirmed / EstimateApproved / PaymentCompleted | Có thông báo tương ứng cho đúng người nhận, không chặn luồng nghiệp vụ chính | P1 |
| NOT-10 | Phân trang vượt biên | `size=0`, `size=500`, `page=-1` | Được kẹp về `[1..100]` và page >= 0 | P2 |

## 10. Tin tức (news-service)

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| NEWS-01 | Tạo bài viết | `POST /api/news-articles` | 201, trạng thái `DRAFT` | P1 |
| NEWS-02 | Danh sách công khai | `GET /api/news-articles` không token | Chỉ trả bài `PUBLISHED` | P1 |
| NEWS-03 | Đọc theo slug | `GET /api/news-articles/{slug}` | 200, `viewCount` tăng 1 | P1 |
| NEWS-04 | Đọc slug của bài DRAFT | | 404/400 | P1 |
| NEWS-05 | Đăng bài | `POST /{id}/publish` khi DRAFT | `PUBLISHED`, có `publishedAt` | P1 |
| NEWS-06 | Đăng lại bài đã ARCHIVED | | 400 trạng thái không cho phép | P2 |
| NEWS-07 | Chuyển về nháp | `POST /{id}/unpublish` | Về `DRAFT`, không còn hiển thị công khai | P1 |
| NEWS-08 | Lưu trữ | `POST /{id}/archive` | `ARCHIVED` | P2 |
| NEWS-09 | Bài nổi bật | `GET /featured` | Chỉ bài PUBLISHED và featured | P2 |
| NEWS-10 | Bài liên quan | `GET /{id}/related` | Cùng danh mục, loại trừ chính nó, chỉ PUBLISHED | P2 |
| NEWS-11 | Danh sách quản trị | `GET /admin` | Trả mọi trạng thái | P2 |
| NEWS-12 | Slug trùng khi cập nhật | Sửa bài sang slug đã tồn tại | 400 | P2 |
| NEWS-13 | Thống kê tin tức | `GET /admin/stats` | Số bài theo trạng thái/danh mục/bình luận đúng | P3 |
| NEWS-14 | Xoá bài viết | `DELETE /{id}` | 204, bình luận của bài bị xoá theo | P1 |
| CMT-01 | Gửi bình luận | `POST /api/news-comments/articles/{id}` | 201 | P1 |
| CMT-02 | Bình luận bài không tồn tại | articleId rác | 400 | P2 |
| CMT-03 | Sắp xếp newest / oldest / mostLiked | `?sort=` | Trả đúng thứ tự tương ứng | P2 |
| CMT-04 | Ẩn bình luận | `PATCH /{id}?active=false` | Không còn trong danh sách công khai | P1 |
| CMT-05 | Danh sách quản lý gồm cả bình luận ẩn | `GET /articles/{id}/all` | Có cả bình luận đã ẩn | P2 |
| CMT-06 | Thích bình luận (idempotent) | Gọi PATCH like 2 lần bởi cùng user | Vẫn đúng 1 lượt thích/người | P1 |
| CMT-07 | Tác giả xoá bình luận của mình | `DELETE /{id}` | 204 | P1 |
| CMT-08 | Người khác xoá bình luận không có quyền | | 4xx | P1 |

## 11. Dịch vụ AI

### 11.1 agent-service

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| AI-01 | Chat rỗng và không ảnh | `POST /api/v1/chat` `{message: ""}` | 422 với hướng dẫn nhập nội dung | P1 |
| AI-02 | Chat text thường | "Tôi cần bảo dưỡng xe 30.000 km" | 200, `response` không rỗng, `session_id` trả về | P1 |
| AI-03 | Chat có ảnh hư hỏng | Gửi `image_base64` | `damage_report` có diện tích (cm², %, px) và giá; `tool_calls` chứa `analyze_vehicle_damage` | P1 |
| AI-04 | Chat streaming | `stream=true` | SSE có event `session_id`, các `content`, và kết thúc `[DONE]` | P1 |
| AI-05 | Chiều dài message tối đa | message > 4000 ký tự | 422 validate | P2 |
| AI-06 | Lịch sử hội thoại | `GET /chat/{session_id}/history` | Trả đúng chuỗi message theo vai trò, có `tool_name` nếu là tool | P1 |
| AI-07 | Reset phiên | `DELETE /chat/{session_id}` | `status=reset`, history sau đó rỗng | P2 |
| AI-08 | Phiên được ghi nhớ | Gửi 2 message cùng `session_id` | Message thứ 2 hiểu ngữ cảnh message 1 | P1 |
| AI-09 | LLM lỗi nhưng đã có damage report | Giả lập agent exception khi có ảnh | Trả 200 với `formatted_text` của detection thay vì 500 | P1 |
| AI-10 | Vehicle brand suy ra từ text | "xe Toyota Camry bị xước" | `vehicle_brand` được trích ra khi request không truyền | P2 |
| AI-11 | Health check | `GET /health` | `{"status":"ok"}` | P3 |

### 11.2 damage-detection-service

| ID | Tên testcase | Các bước / Dữ liệu | Kết quả mong đợi | P |
|---|---|---|---|---|
| DD-01 | Detect từ base64 | `POST /api/v1/detect` với ảnh base64 hợp lệ | 200, `num_detections`, `damages`, tổng diện tích và chi phí | P1 |
| DD-02 | Không truyền ảnh | `{}` | 422 "Provide image_url or image_base64" | P1 |
| DD-03 | image_url sai scheme | `ftp://...` | 422 "must start with http" | P2 |
| DD-04 | Ảnh hỏng/không decode được | base64 của text | 422 "Failed to decode image" | P1 |
| DD-05 | Ảnh quá lớn | Cạnh > 1600 px | Ảnh được resize về tối đa 1600 trước khi suy luận | P2 |
| DD-06 | Upload file | `POST /detect/upload` multipart | 200, kết quả như DD-01 | P1 |
| DD-07 | Visualize | `POST /detect/visualize` | Trả JPEG annotated, không phải JSON | P2 |
| DD-08 | Brand + segment ảnh hưởng giá | Cùng ảnh, `vehicle_segment` khác nhau | `price_multiplier` và `total_estimated_cost_vnd` khác nhau tương ứng | P1 |
| DD-09 | Không phát hiện hư hỏng | Ảnh xe nguyên vẹn | `num_detections = 0`, tổng chi phí = 0, `summary` vẫn trả về | P2 |
| DD-10 | Thứ tự khuyến nghị | Nhiều hư hỏng | `recommended_items` và combo discount nhất quán với tổng tiền | P2 |
| DD-11 | Health check | `GET /health` | `{"status":"ok"}` | P3 |

---

## 12. Luồng end-to-end chính

| ID | Kịch bản | Các bước tóm tắt | Kết quả mong đợi | P |
|---|---|---|---|---|
| E2E-01 | Đặt lịch → tiếp nhận → sửa → thu tiền → đóng | Khách đặt lịch → staff check-in → tạo Work Order → chẩn đoán → báo giá → khách duyệt → giữ phụ tùng → gán thợ → làm xong → hoàn thành phiếu → hoá đơn → thanh toán → phiếu CLOSED → booking FULFILLED | Toàn bộ trạng thái đúng chuỗi, không bước nào bị bỏ, booking đóng khi thanh toán xong | P1 |
| E2E-02 | Khách từ chối toàn bộ báo giá ban đầu | Báo giá INITIAL bị reject hết | Work Order `CANCELED`, booking `CANCELLED`, phụ tùng được nhả, sức chứa được trả lại | P1 |
| E2E-03 | Báo giá bổ sung trong lúc sửa | WO IN_PROGRESS → tạo SUPPLEMENTARY → khách duyệt 1 phần | Chỉ hạng mục được duyệt thi hành; WO không đổi trạng thái khi submit | P1 |
| E2E-04 | Thanh toán nhiều lần | Thanh toán 30% rồi 70% | Hoá đơn PARTIALLY_PAID → PAID, chỉ 1 event PaymentCompleted | P1 |
| E2E-05 | Hoàn tiền sau khi đóng phiếu | Đã PAID và WO CLOSED, refund 1 payment | Hoá đơn về PARTIALLY_PAID, refund event phát đi, dữ liệu phiếu phản ánh hành vi thực tế của handler | P2 |
| E2E-06 | Phiếu bị huỷ sau khi đã có hoá đơn nháp | Tạo hoá đơn UNPAID rồi huỷ phiếu | Hoá đơn tự `VOID` qua `WorkOrderCanceled` | P1 |
| E2E-07 | Giữ chỗ thất bại do thiếu tồn | Báo giá có phụ tùng vượt tồn | `PartsReservationFailed` → part line FAILED → tư vấn viên phải xử lý, phiếu không tự chạy tiếp | P1 |
| E2E-08 | Đăng ký khách mới → đặt lịch | Register → customer profile tự tạo → đặt lịch thành công | Không cần tạo customer thủ công | P1 |
