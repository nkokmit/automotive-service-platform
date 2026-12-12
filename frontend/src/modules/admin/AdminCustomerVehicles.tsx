import { useEffect, useMemo, useState } from "react";
import {
  IconCar,
  IconUsers,
  IconWrench,
  IconSearch,
  IconPlus,
  IconRefresh,
  IconCalendar,
  IconCheckCircle,
  IconClose,
  IconEdit,
  IconTrash,
  IconEye,
  IconEyeOff,
} from "../../components/icons";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import Card from "../../components/Card";
import Input from "../../components/Input";
import { ConfirmModal } from "../../components/AdminTable";
import Pagination, { useClientPagination } from "../../components/Pagination";
import { useToast } from "../../components/Toast";
import { customerVehicleApi } from "../../api/endpoints/customerVehicle";
import { hasTokenAuthority } from "../../api/session";
import AddVehicleModal from "./AddVehicleModal";
import AddCustomerModal from "./AddCustomerModal";
import ServiceHistoryDetailModal from "./ServiceHistoryDetailModal";
import type {
  CustomerResponse,
  ServiceHistoryResponse,
  ServiceRecordType,
  VehicleResponse,
} from "../../api/types";

type SubTab = "vehicles" | "customers" | "history";

const RECORD_TYPE_META: Record<
  ServiceRecordType,
  { label: string; tone: "primary" | "accent" | "warning" }
> = {
  GARAGE_SERVICE: { label: "Hệ thống AutoCare", tone: "accent" },
  EXTERNAL_SERVICE: { label: "Garage ngoài", tone: "primary" },
  CUSTOMER_REPORTED: { label: "Khách tự báo", tone: "warning" },
};

function fmtDate(iso?: string | null) {
  if (!iso) return "-";
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso.slice(0, 10);
    return d.toLocaleDateString("vi-VN");
  } catch {
    return iso.slice(0, 10);
  }
}

export default function AdminCustomerVehicles() {
  const t = useToast();
  const [subTab, setSubTab] = useState<SubTab>("vehicles");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  const [vehicles, setVehicles] = useState<VehicleResponse[]>([]);
  const [customers, setCustomers] = useState<CustomerResponse[]>([]);
  const [histories, setHistories] = useState<ServiceHistoryResponse[]>([]);

  /**
   * Lọc client-side cho tab "Nhật ký bảo dưỡng".
   *
   * Backend `GET /api/service-history` không có tham số lọc theo từ khoá (giống
   * `/me` và `/customers/{id}` - thứ tự `serviceDate` giảm dần là ý nghĩa của
   * màn hình). Số bản ghi lịch sử trong một gara là nhỏ, nên lọc ở client vừa
   * đủ và giữ được thứ tự đúng.
   */
  const [historyKeyword, setHistoryKeyword] = useState("");

  // Modal states
  const [selectedVehicle, setSelectedVehicle] = useState<VehicleResponse | null>(null);
  const [vehicleHistories, setVehicleHistories] = useState<ServiceHistoryResponse[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [showAddVehicle, setShowAddVehicle] = useState(false);
  /** Xe đang được sửa (null = không mở modal sửa). */
  const [editingVehicle, setEditingVehicle] = useState<VehicleResponse | null>(
    null,
  );
  /** Xe đang chờ xác nhận xoá (soft delete). */
  const [deletingVehicle, setDeletingVehicle] = useState<VehicleResponse | null>(
    null,
  );
  /** Đang gọi API - disable nút để tránh bấm 2 lần. */
  const [busyId, setBusyId] = useState<string | null>(null);

  /**
   * Modal lịch sử bảo dưỡng theo KHÁCH HÀNG.
   *
   * Tách khỏi modal theo XE: lịch sử theo khách gom mọi lần khách đó mang
   * BẤT KỲ xe nào tới, nên đây là góc nhìn khác với lịch sử kỹ thuật của
   * một chiếc xe.
   */
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerResponse | null>(null);
  const [customerHistories, setCustomerHistories] = useState<ServiceHistoryResponse[]>([]);
  const [loadingCustomerHistory, setLoadingCustomerHistory] = useState(false);

  const [showAddCustomer, setShowAddCustomer] = useState(false);
  /** Khách hàng đang được sửa (null = không mở modal sửa). */
  const [editingCustomer, setEditingCustomer] = useState<CustomerResponse | null>(
    null,
  );
  /** Khách hàng đang chờ xác nhận xoá. */
  const [deletingCustomer, setDeletingCustomer] = useState<CustomerResponse | null>(
    null,
  );
  /** Bản ghi nhật ký bảo dưỡng đang xem chi tiết. */
  const [detailHistory, setDetailHistory] = useState<ServiceHistoryResponse | null>(
    null,
  );

  /**
   * Quyền ghi - đọc từ claim `authorities` của access token.
   *
   * Khớp đúng `@PreAuthorize` của `customer-vehicle-service`:
   * VEHICLE_CREATE / VEHICLE_UPDATE / VEHICLE_DELETE và
   * CUSTOMER_CREATE / CUSTOMER_UPDATE / CUSTOMER_DELETE.
   *
   * Backend vẫn là nơi thực thi thật - đây chỉ để ẩn/hiện nút.
   */
  const canCreateVehicle = hasTokenAuthority("VEHICLE_CREATE");
  const canUpdateVehicle = hasTokenAuthority("VEHICLE_UPDATE");
  const canDeleteVehicle = hasTokenAuthority("VEHICLE_DELETE");
  const canCreateCustomer = hasTokenAuthority("CUSTOMER_CREATE");
  const canUpdateCustomer = hasTokenAuthority("CUSTOMER_UPDATE");
  const canDeleteCustomer = hasTokenAuthority("CUSTOMER_DELETE");

  const [newHistory, setNewHistory] = useState({
    recordType: "EXTERNAL_SERVICE" as "EXTERNAL_SERVICE" | "CUSTOMER_REPORTED",
    odometerKm: "",
    summary: "",
    description: "",
    garageName: "AutoCare Workshop",
  });

  /**
   * Lịch sử đã lọc theo từ khoá - khớp biển số, tên khách hàng, hạng mục,
   * tên garage hoặc loại bản ghi.
   */
  const filteredHistories = useMemo(() => {
    const kw = historyKeyword.trim().toLowerCase();
    if (!kw) return histories;
    return histories.filter((h) =>
      [
        h.licensePlate,
        h.customerName,
        h.summary,
        h.garageName,
        h.vehicleMake,
        h.vehicleModel,
        h.recordType,
      ].some((v) => v?.toLowerCase().includes(kw)),
    );
  }, [histories, historyKeyword]);

  const loadAll = async (kw = search) => {
    setLoading(true);
    try {
      const [vPage, cPage, hPage] = await Promise.all([
        customerVehicleApi.listVehicles({ keyword: kw || undefined, size: 50 }),
        customerVehicleApi.listCustomers({ keyword: kw || undefined, size: 50 }),
        // Góc nhìn quản trị: TOÀN BỘ lịch sử bảo dưỡng của gara.
        //
        // Trước đây dùng `getMyServiceHistory` (lịch sử của chính người đang
        // đăng nhập) - nên nhân viên đăng nhập bằng tài khoản không gắn với hồ
        // sơ khách hàng nào sẽ thấy trang rỗng, còn những lần khách hàng mang
        // xe tới lại không hiện ở đâu cả. `GET /api/service-history` trả về đúng
        // "nhật ký bảo dưỡng của gara" mà màn hình này cần.
        customerVehicleApi.getAllServiceHistory(0, 50),
      ]);
      setVehicles(vPage.items || []);
      setCustomers(cPage.items || []);
      setHistories(hPage.items || []);
    } catch (err) {
      t.error("Không thể tải dữ liệu từ customer-vehicle-service");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll("");
  }, []);

  // Phân trang phía client cho 3 danh sách của màn này.
  const vehiclesPage = useClientPagination(vehicles, { resetKey: search });
  const customersPage = useClientPagination(customers, { resetKey: search });
  const historyPage = useClientPagination(filteredHistories, {
    resetKey: historyKeyword,
  });

  const openVehicleHistory = async (v: VehicleResponse) => {
    setSelectedVehicle(v);
    setNewHistory((prev) => ({
      ...prev,
      odometerKm: v.odometerKm ? String(v.odometerKm) : "",
    }));
    setLoadingHistory(true);
    try {
      const res = await customerVehicleApi.getVehicleServiceHistory(v.id, 0, 30);
      setVehicleHistories(res.items || []);
    } catch {
      setVehicleHistories([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  const openCustomerHistory = async (c: CustomerResponse) => {
    setSelectedCustomer(c);
    setLoadingCustomerHistory(true);
    try {
      const res = await customerVehicleApi.getCustomerServiceHistory(c.id, 0, 50);
      setCustomerHistories(res.items || []);
    } catch (err) {
      setCustomerHistories([]);
      t.error(
        (err as Error).message || "Không tải được lịch sử bảo dưỡng của khách hàng",
      );
    } finally {
      setLoadingCustomerHistory(false);
    }
  };

  /**
   * Bật/tắt trạng thái hoạt động của xe.
   *
   * <p>Gửi lại TOÀN BỘ DTO hiện tại kèm `isActive` mới - backend `PUT` chỉ ghi
   * đè field khác null nên phải giữ nguyên các field còn lại, nếu không sẽ mất
   * dữ liệu.
   */
  const handleToggleVehicleActive = async (
    v: VehicleResponse,
    next: boolean,
  ) => {
    setBusyId(v.id);
    try {
      await customerVehicleApi.updateVehicle(v.id, {
        licensePlate: v.licensePlate,
        make: v.make ?? "",
        model: v.model ?? "",
        modelYear: v.modelYear,
        trim: v.trim,
        color: v.color,
        fuelType: v.fuelType,
        transmission: v.transmission,
        odometerKm: v.odometerKm,
        notes: v.notes,
        isActive: next,
      });
      setVehicles((prev) =>
        prev.map((x) => (x.id === v.id ? { ...x, isActive: next } : x)),
      );
      t.success(
        next
          ? `Đã kích hoạt lại xe ${v.licensePlate}`
          : `Đã tạm ngưng xe ${v.licensePlate}`,
      );
    } catch (err) {
      t.error(
        (err as Error).message || "Không đổi được trạng thái của xe",
      );
    } finally {
      setBusyId(null);
    }
  };

  /** Xoá xe - backend soft delete (giữ lại lịch sử bảo dưỡng để audit). */
  const handleDeleteVehicle = async () => {
    if (!deletingVehicle) return;
    const target = deletingVehicle;
    setBusyId(target.id);
    try {
      await customerVehicleApi.deleteVehicle(target.id);
      setVehicles((prev) => prev.filter((x) => x.id !== target.id));
      setDeletingVehicle(null);
      t.success(`Đã xoá hồ sơ xe ${target.licensePlate}`);
    } catch (err) {
      t.error((err as Error).message || "Không xoá được hồ sơ xe");
    } finally {
      setBusyId(null);
    }
  };

  /** Bật/tắt trạng thái hoạt động của khách hàng. */
  const handleToggleCustomerActive = async (
    c: CustomerResponse,
    next: boolean,
  ) => {
    setBusyId(c.id);
    try {
      await customerVehicleApi.updateCustomer(c.id, {
        fullName: c.fullName ?? "",
        phone: c.phone,
        email: c.email,
        address: c.address,
        notes: c.notes,
        isActive: next,
      });
      setCustomers((prev) =>
        prev.map((x) => (x.id === c.id ? { ...x, isActive: next } : x)),
      );
      t.success(
        next
          ? `Đã kích hoạt lại khách hàng ${c.fullName}`
          : `Đã tạm ngưng khách hàng ${c.fullName}`,
      );
    } catch (err) {
      t.error(
        (err as Error).message || "Không đổi được trạng thái của khách hàng",
      );
    } finally {
      setBusyId(null);
    }
  };

  /** Xoá khách hàng - backend soft delete, giữ nguyên lịch sử bảo dưỡng. */
  const handleDeleteCustomer = async () => {
    if (!deletingCustomer) return;
    const target = deletingCustomer;
    setBusyId(target.id);
    try {
      await customerVehicleApi.deleteCustomer(target.id);
      setCustomers((prev) => prev.filter((x) => x.id !== target.id));
      setDeletingCustomer(null);
      t.success(`Đã xoá hồ sơ khách hàng ${target.fullName}`);
    } catch (err) {
      t.error((err as Error).message || "Không xoá được hồ sơ khách hàng");
    } finally {
      setBusyId(null);
    }
  };

  const handleAddServiceHistory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVehicle || !newHistory.summary.trim()) {
      t.error("Vui lòng nhập hạng mục bảo dưỡng/sửa chữa");
      return;
    }
    try {
      await customerVehicleApi.createVehicleServiceHistory(selectedVehicle.id, {
        recordType: newHistory.recordType,
        serviceDate: new Date().toISOString(),
        odometerKm: newHistory.odometerKm ? Number(newHistory.odometerKm) : selectedVehicle.odometerKm,
        summary: newHistory.summary.trim(),
        description: newHistory.description.trim() || null,
        garageName: newHistory.garageName.trim() || null,
      });
      t.success("Đã ghi nhận lịch sử bảo dưỡng cho xe " + selectedVehicle.licensePlate);
      setNewHistory((prev) => ({ ...prev, summary: "", description: "" }));
      await openVehicleHistory(selectedVehicle);
      await loadAll();
    } catch (err) {
      t.error((err as Error).message || "Không thể thêm lịch sử bảo dưỡng");
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <IconCar size={22} />
            </span>
            Hồ sơ Xe & Khách hàng (Customer-Vehicle Service)
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            {vehicles.length} phương tiện · {customers.length} khách hàng ·{" "}
            {histories.length} bản ghi bảo dưỡng
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadAll()}
            disabled={loading}
          >
            <IconRefresh size={14} className={loading ? "animate-spin" : ""} />
            Làm mới
          </Button>
          {canCreateVehicle && (
            <Button size="sm" onClick={() => setShowAddVehicle(true)}>
              <IconPlus size={14} /> Thêm xe
            </Button>
          )}
          {canCreateCustomer && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowAddCustomer(true)}
            >
              <IconPlus size={14} /> Thêm khách hàng
            </Button>
          )}
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex gap-1.5 flex-wrap">
          <button
            onClick={() => setSubTab("vehicles")}
            className={[
              "flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors",
              subTab === "vehicles"
                ? "bg-primary text-white"
                : "bg-white border border-ink/10 text-ink hover:bg-bgsoft",
            ].join(" ")}
          >
            <IconCar size={16} />
            Phương tiện ({vehicles.length})
          </button>
          <button
            onClick={() => setSubTab("customers")}
            className={[
              "flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors",
              subTab === "customers"
                ? "bg-primary text-white"
                : "bg-white border border-ink/10 text-ink hover:bg-bgsoft",
            ].join(" ")}
          >
            <IconUsers size={16} />
            Khách hàng ({customers.length})
          </button>
          <button
            onClick={() => setSubTab("history")}
            className={[
              "flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-colors",
              subTab === "history"
                ? "bg-primary text-white"
                : "bg-white border border-ink/10 text-ink hover:bg-bgsoft",
            ].join(" ")}
          >
            <IconWrench size={16} />
            Nhật ký bảo dưỡng ({historyKeyword ? filteredHistories.length : histories.length})
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadAll(search);
          }}
          className="flex items-center gap-2 max-w-md w-full"
        >
          <div className="flex-1 flex items-center gap-2 h-10 px-3 rounded-xl border border-ink/15 bg-white">
            <IconSearch size={16} className="text-ink-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm biển số (51H-123.45), hãng xe, tên KH, SĐT..."
              className="flex-1 bg-transparent outline-none text-sm"
            />
          </div>
          <Button type="submit" size="sm" variant="outline">
            Tìm
          </Button>
        </form>
      </div>

      {/* Tab 1: Vehicles */}
      {subTab === "vehicles" && (
        <div className="bg-white border border-ink/8 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-muted uppercase border-b border-ink/8 bg-bgsoft/40">
                  <th className="px-4 py-3 font-medium">Biển số</th>
                  <th className="px-4 py-3 font-medium">Hãng & Dòng xe</th>
                  <th className="px-4 py-3 font-medium">Thông số</th>
                  <th className="px-4 py-3 font-medium text-right">Số ODO</th>
                  <th className="px-4 py-3 font-medium text-center">Trạng thái</th>
                  <th className="px-4 py-3 font-medium text-right">Lịch sử bảo dưỡng</th>
                  <th className="px-4 py-3 font-medium text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {vehiclesPage.paged.map((v) => (
                  <tr
                    key={v.id}
                    className="border-b border-ink/5 hover:bg-bgsoft/30"
                  >
                    <td className="px-4 py-3">
                      <span className="font-mono font-bold text-primary bg-primary/10 px-2.5 py-1 rounded-lg text-xs">
                        {v.licensePlate}
                      </span>
                      {v.vin && (
                        <div className="text-[11px] text-ink-muted mt-1 font-mono">
                          VIN: {v.vin}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink">
                        {v.make} {v.model} {v.trim || ""}
                      </div>
                      <div className="text-xs text-ink-muted">
                        Đời {v.modelYear || "-"} · Màu: {v.color || "-"}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-light">
                      <div>Nhiên liệu: {v.fuelType || "-"}</div>
                      <div>Hộp số: {v.transmission || "-"}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-ink">
                      {v.odometerKm != null
                        ? `${v.odometerKm.toLocaleString("vi-VN")} km`
                        : "-"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {v.isActive ? (
                        <Badge tone="accent">Hoạt động</Badge>
                      ) : (
                        <Badge tone="warning">Tạm ngưng</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void openVehicleHistory(v)}
                      >
                        <IconWrench size={14} /> Xem & Ghi lịch sử
                      </Button>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canUpdateVehicle && (
                        <Button
                          size="sm"
                          variant="outline"
                          title="Sửa hồ sơ xe"
                          aria-label="Sửa hồ sơ xe"
                          className="mr-1"
                          onClick={() => setEditingVehicle(v)}
                        >
                          <IconEdit size={14} />
                        </Button>
                      )}
                      {canUpdateVehicle && (
                        <Button
                          size="sm"
                          variant="outline"
                          title={
                            v.isActive
                              ? "Tạm ngưng xe"
                              : "Kích hoạt lại xe"
                          }
                          aria-label={
                            v.isActive ? "Tạm ngưng xe" : "Kích hoạt lại xe"
                          }
                          className="mr-1"
                          disabled={busyId === v.id}
                          onClick={() =>
                            void handleToggleVehicleActive(v, !v.isActive)
                          }
                        >
                          {v.isActive ? (
                            <IconEyeOff size={14} />
                          ) : (
                            <IconEye size={14} />
                          )}
                        </Button>
                      )}
                      {canDeleteVehicle && (
                        <Button
                          size="sm"
                          variant="outline"
                          title="Xoá hồ sơ xe"
                          aria-label="Xoá hồ sơ xe"
                          className="text-red-500 border-red-200 hover:bg-red-50"
                          disabled={busyId === v.id}
                          onClick={() => setDeletingVehicle(v)}
                        >
                          <IconTrash size={14} />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={vehiclesPage.page}
            pageSize={vehiclesPage.pageSize}
            totalItems={vehiclesPage.total}
            onPageChange={vehiclesPage.setPage}
            itemLabel="phương tiện"
          />
        </div>
      )}

      {/* Tab 2: Customers */}
      {subTab === "customers" && (
        <div className="bg-white border border-ink/8 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-muted uppercase border-b border-ink/8 bg-bgsoft/40">
                  <th className="px-4 py-3 font-medium">Khách hàng</th>
                  <th className="px-4 py-3 font-medium">Liên hệ</th>
                  <th className="px-4 py-3 font-medium">Địa chỉ</th>
                  <th className="px-4 py-3 font-medium">Ghi chú</th>
                  <th className="px-4 py-3 font-medium text-center">
                    Tài khoản
                  </th>
                  <th className="px-4 py-3 font-medium text-center">Trạng thái</th>
                  <th className="px-4 py-3 font-medium text-right">Lịch sử bảo dưỡng</th>
                  <th className="px-4 py-3 font-medium text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {customersPage.paged.map((c) => (
                  <tr
                    key={c.id}
                    className="border-b border-ink/5 hover:bg-bgsoft/30"
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink">{c.fullName}</div>
                      <div className="text-[11px] text-ink-muted font-mono">
                        ID: {c.id.slice(0, 8)}…
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium text-ink">{c.phone || "-"}</div>
                      <div className="text-ink-muted">{c.email || "-"}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-light max-w-xs">
                      {c.address || "-"}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-muted max-w-xs">
                      {c.notes || "-"}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {c.userId ? (
                        <Badge tone="accent">Đã liên kết</Badge>
                      ) : (
                        <Badge tone="warning">Chưa liên kết</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {c.isActive ? (
                        <Badge tone="accent">Đang hoạt động</Badge>
                      ) : (
                        <Badge tone="warning">Tạm ngưng</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void openCustomerHistory(c)}
                      >
                        <IconWrench size={14} /> Xem lịch sử
                      </Button>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {canUpdateCustomer && (
                        <Button
                          size="sm"
                          variant="outline"
                          title="Sửa hồ sơ khách hàng"
                          aria-label="Sửa hồ sơ khách hàng"
                          className="mr-1"
                          onClick={() => setEditingCustomer(c)}
                        >
                          <IconEdit size={14} />
                        </Button>
                      )}
                      {canUpdateCustomer && (
                        <Button
                          size="sm"
                          variant="outline"
                          title={
                            c.isActive
                              ? "Tạm ngưng khách hàng"
                              : "Kích hoạt lại khách hàng"
                          }
                          aria-label={
                            c.isActive
                              ? "Tạm ngưng khách hàng"
                              : "Kích hoạt lại khách hàng"
                          }
                          className="mr-1"
                          disabled={busyId === c.id}
                          onClick={() =>
                            void handleToggleCustomerActive(c, !c.isActive)
                          }
                        >
                          {c.isActive ? (
                            <IconEyeOff size={14} />
                          ) : (
                            <IconEye size={14} />
                          )}
                        </Button>
                      )}
                      {canDeleteCustomer && (
                        <Button
                          size="sm"
                          variant="outline"
                          title="Xoá hồ sơ khách hàng"
                          aria-label="Xoá hồ sơ khách hàng"
                          className="text-red-500 border-red-200 hover:bg-red-50"
                          disabled={busyId === c.id}
                          onClick={() => setDeletingCustomer(c)}
                        >
                          <IconTrash size={14} />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={customersPage.page}
            pageSize={customersPage.pageSize}
            totalItems={customersPage.total}
            onPageChange={customersPage.setPage}
            itemLabel="khách hàng"
          />
        </div>
      )}

      {/* Tab 3: Service History Timeline */}
      {subTab === "history" && (
        <div className="space-y-3">
          {/* Ô lọc: biển số / tên khách / hạng mục / garage */}
          <div className="flex items-center gap-2 bg-white border border-ink/15 rounded-xl px-3 h-10 max-w-md w-full">
            <IconSearch size={16} className="text-ink-muted shrink-0" />
            <input
              type="text"
              value={historyKeyword}
              onChange={(e) => setHistoryKeyword(e.target.value)}
              placeholder="Lọc theo biển số, tên khách, hạng mục..."
              className="flex-1 bg-transparent outline-none text-sm"
            />
            {historyKeyword && (
              <button
                onClick={() => setHistoryKeyword("")}
                className="text-ink-muted hover:text-ink shrink-0"
                aria-label="Xoá bộ lọc"
              >
                <IconClose size={14} />
              </button>
            )}
          </div>

          {filteredHistories.length === 0 ? (
            <div className="bg-white border border-ink/8 rounded-2xl p-10 text-center text-sm text-ink-muted">
              {historyKeyword
                ? "Không có bản ghi bảo dưỡng nào khớp từ khoá."
                : "Chưa có bản ghi bảo dưỡng nào."}
            </div>
          ) : (
            historyPage.paged.map((h) => {
            const meta = RECORD_TYPE_META[h.recordType] || {
              label: h.recordType,
              tone: "default" as const,
            };
            return (
              <Card
                key={h.id}
                hover={false}
                className="cursor-pointer transition-colors hover:border-primary/40"
              >
                <button
                  type="button"
                  onClick={() => setDetailHistory(h)}
                  className="w-full text-left p-4 flex items-start justify-between gap-4 flex-wrap"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {h.licensePlate && (
                        <span className="font-mono font-bold text-xs bg-primary/10 text-primary px-2 py-0.5 rounded">
                          {h.licensePlate}
                        </span>
                      )}
                      <span className="font-bold text-ink">{h.summary}</span>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </div>
                    {h.description && (
                      <p className="text-sm text-ink-light line-clamp-2">
                        {h.description}
                      </p>
                    )}
                    <div className="text-xs text-ink-muted flex flex-wrap gap-3 pt-1">
                      <span className="flex items-center gap-1">
                        <IconCalendar size={12} /> {fmtDate(h.serviceDate)}
                      </span>
                      {h.odometerKm != null && (
                        <span>
                          · ODO:{" "}
                          <strong className="text-ink">
                            {h.odometerKm.toLocaleString("vi-VN")} km
                          </strong>
                        </span>
                      )}
                      {h.garageName && <span>· Garage: {h.garageName}</span>}
                      {h.customerName && (
                        <span>· Người mang xe: {h.customerName}</span>
                      )}
                    </div>
                  </div>
                  <span className="text-[11px] text-primary font-medium shrink-0 self-center">
                    Xem chi tiết
                  </span>
                </button>
              </Card>
            );
            })
          )}

          <Pagination
            page={historyPage.page}
            pageSize={historyPage.pageSize}
            totalItems={historyPage.total}
            onPageChange={historyPage.setPage}
            itemLabel="bản ghi"
          />
        </div>
      )}

      {/* Modal: Vehicle Service History & Add Record */}
      {selectedVehicle && (
        <div
          className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4"
          onClick={() => setSelectedVehicle(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-ink/10 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-primary bg-primary/10 px-2.5 py-1 rounded-lg text-sm">
                    {selectedVehicle.licensePlate}
                  </span>
                  <h3 className="text-lg font-bold">
                    {selectedVehicle.make} {selectedVehicle.model}{" "}
                    {selectedVehicle.trim || ""} ({selectedVehicle.modelYear})
                  </h3>
                </div>
                <p className="text-xs text-ink-muted mt-1">
                  ODO hiện tại:{" "}
                  <strong>
                    {(selectedVehicle.odometerKm || 0).toLocaleString("vi-VN")} km
                  </strong>{" "}
                  · VIN: {selectedVehicle.vin || "Chưa đăng ký"}
                </p>
              </div>
              <button
                onClick={() => setSelectedVehicle(null)}
                className="p-1.5 rounded-lg hover:bg-bgsoft"
              >
                <IconClose size={18} />
              </button>
            </div>

            {/* Add new history form */}
            <form
              onSubmit={handleAddServiceHistory}
              className="bg-bgsoft/50 rounded-xl p-4 space-y-3 border border-ink/8"
            >
              <div className="text-sm font-bold flex items-center gap-1.5">
                <IconPlus size={15} className="text-primary" />
                Ghi nhận lần bảo dưỡng / sửa chữa mới
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <Input
                  label="Hạng mục tóm tắt *"
                  placeholder="VD: Bảo dưỡng định kỳ 45.000 km"
                  value={newHistory.summary}
                  onChange={(e) =>
                    setNewHistory({ ...newHistory, summary: e.target.value })
                  }
                  required
                />
                <Input
                  label="Số km (ODO) lúc bảo dưỡng"
                  type="number"
                  value={newHistory.odometerKm}
                  onChange={(e) =>
                    setNewHistory({ ...newHistory, odometerKm: e.target.value })
                  }
                />
                <Input
                  label="Tên Garage thực hiện"
                  value={newHistory.garageName}
                  onChange={(e) =>
                    setNewHistory({ ...newHistory, garageName: e.target.value })
                  }
                />
                <div>
                  <label className="block text-xs font-medium text-ink mb-1">
                    Nguồn bản ghi
                  </label>
                  <select
                    value={newHistory.recordType}
                    onChange={(e) =>
                      setNewHistory({
                        ...newHistory,
                        recordType: e.target.value as
                          | "EXTERNAL_SERVICE"
                          | "CUSTOMER_REPORTED",
                      })
                    }
                    className="w-full h-10 px-3 rounded-xl border border-ink/15 bg-white text-sm"
                  >
                    <option value="EXTERNAL_SERVICE">
                      EXTERNAL_SERVICE (Garage đối tác)
                    </option>
                    <option value="CUSTOMER_REPORTED">
                      CUSTOMER_REPORTED (Khách tự báo)
                    </option>
                  </select>
                </div>
              </div>
              <Input
                label="Mô tả chi tiết phụ tùng / công việc"
                placeholder="VD: Thay dầu tổng hợp 0W-20, lọc dầu, đảo lốp cân bằng động..."
                value={newHistory.description}
                onChange={(e) =>
                  setNewHistory({ ...newHistory, description: e.target.value })
                }
              />
              <div className="flex justify-end">
                <Button type="submit" size="sm">
                  <IconCheckCircle size={14} /> Lưu vào lịch sử xe
                </Button>
              </div>
            </form>

            {/* History list */}
            <div className="space-y-3">
              <h4 className="font-bold text-sm">
                Lịch sử đã ghi nhận ({vehicleHistories.length})
              </h4>
              {loadingHistory ? (
                <div className="text-sm text-ink-muted py-4">Đang tải...</div>
              ) : vehicleHistories.length === 0 ? (
                <div className="text-sm text-ink-muted py-4">
                  Chưa có bản ghi lịch sử bảo dưỡng nào cho xe này.
                </div>
              ) : (
                vehicleHistories.map((h) => {
                  const meta = RECORD_TYPE_META[h.recordType] || {
                    label: h.recordType,
                    tone: "default" as const,
                  };
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setDetailHistory(h)}
                      className="w-full text-left p-3.5 rounded-xl border border-ink/10 space-y-1 transition-colors hover:border-primary/40"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-ink">
                          {h.summary}
                        </span>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </div>
                      {h.description && (
                        <p className="text-xs text-ink-light line-clamp-2">
                          {h.description}
                        </p>
                      )}
                      <div className="text-[11px] text-ink-muted flex flex-wrap gap-3 pt-1">
                        <span>Ngày: {fmtDate(h.serviceDate)}</span>
                        {h.odometerKm != null && (
                          <span>
                            ODO: {h.odometerKm.toLocaleString("vi-VN")} km
                          </span>
                        )}
                        {h.garageName && <span>Garage: {h.garageName}</span>}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Customer Service History (GET /api/customers/{id}/service-history) */}
      {selectedCustomer && (
        <div
          className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4"
          onClick={() => setSelectedCustomer(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-ink/10 pb-4">
              <div>
                <h3 className="text-lg font-bold">
                  Lịch sử bảo dưỡng - {selectedCustomer.fullName}
                </h3>
                <p className="text-xs text-ink-muted mt-1">
                  Mọi lần khách hàng mang xe đến, mới nhất trước
                  {selectedCustomer.phone ? ` · ${selectedCustomer.phone}` : ""}
                </p>
              </div>
              <button
                onClick={() => setSelectedCustomer(null)}
                className="p-1.5 rounded-lg hover:bg-bgsoft"
                aria-label="Đóng"
              >
                <IconClose size={18} />
              </button>
            </div>

            {loadingCustomerHistory ? (
              <div className="text-sm text-ink-muted py-6 text-center">
                Đang tải lịch sử...
              </div>
            ) : customerHistories.length === 0 ? (
              <div className="text-sm text-ink-muted py-6 text-center">
                Khách hàng này chưa có bản ghi bảo dưỡng nào.
              </div>
            ) : (
              <div className="space-y-3">
                {customerHistories.map((h) => {
                  const meta = RECORD_TYPE_META[h.recordType] || {
                    label: h.recordType,
                    tone: "default" as const,
                  };
                  return (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setDetailHistory(h)}
                      className="w-full text-left p-3.5 rounded-xl border border-ink/10 space-y-1 transition-colors hover:border-primary/40"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-ink">
                          {h.summary}
                        </span>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </div>
                      {h.description && (
                        <p className="text-xs text-ink-light line-clamp-2">
                          {h.description}
                        </p>
                      )}
                      <div className="text-[11px] text-ink-muted flex flex-wrap gap-3 pt-1">
                        <span>Ngày: {fmtDate(h.serviceDate)}</span>
                        {h.odometerKm != null && (
                          <span>
                            ODO: {h.odometerKm.toLocaleString("vi-VN")} km
                          </span>
                        )}
                        {h.garageName && <span>Garage: {h.garageName}</span>}
                        {h.licensePlate && (
                          <span className="font-mono font-bold text-primary">
                            {h.licensePlate}
                          </span>
                        )}
                        {(h.vehicleMake || h.vehicleModel) && (
                          <span>
                            {[h.vehicleMake, h.vehicleModel]
                              .filter(Boolean)
                              .join(" ")}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Add / Edit Vehicle - dùng chung với màn "Lịch hẹn xưởng". */}
      {showAddVehicle && (
        <AddVehicleModal
          onClose={() => setShowAddVehicle(false)}
          onCreated={() => void loadAll()}
        />
      )}
      {editingVehicle && (
        <AddVehicleModal
          vehicle={editingVehicle}
          onClose={() => setEditingVehicle(null)}
          onCreated={() => void loadAll()}
        />
      )}

      {/* Modal: Add / Edit Customer */}
      {showAddCustomer && (
        <AddCustomerModal
          onClose={() => setShowAddCustomer(false)}
          onSaved={() => void loadAll()}
        />
      )}
      {editingCustomer && (
        <AddCustomerModal
          customer={editingCustomer}
          onClose={() => setEditingCustomer(null)}
          onSaved={() => void loadAll()}
        />
      )}

      {/* Modal: chi tiết một bản ghi nhật ký bảo dưỡng */}
      {detailHistory && (
        <ServiceHistoryDetailModal
          history={detailHistory}
          onClose={() => setDetailHistory(null)}
        />
      )}

      {/* Xác nhận xoá - backend soft delete, lịch sử bảo dưỡng được giữ lại. */}
      {deletingVehicle && (
        <ConfirmModal
          title="Xác nhận xoá hồ sơ xe?"
          description={
            <>
              Bạn có chắc muốn xoá xe{" "}
              <strong>{deletingVehicle.licensePlate}</strong>? Hồ sơ xe sẽ bị ẩn
              khỏi danh sách, nhưng lịch sử bảo dưỡng vẫn được giữ để đối chiếu.
            </>
          }
          confirmLabel="Xoá"
          confirmTone="danger"
          loading={busyId === deletingVehicle.id}
          onClose={() => setDeletingVehicle(null)}
          onConfirm={() => void handleDeleteVehicle()}
        />
      )}
      {deletingCustomer && (
        <ConfirmModal
          title="Xác nhận xoá hồ sơ khách hàng?"
          description={
            <>
              Bạn có chắc muốn xoá hồ sơ{" "}
              <strong>{deletingCustomer.fullName}</strong>? Hồ sơ sẽ bị ẩn khỏi
              danh sách, nhưng lịch sử bảo dưỡng của các lần khách mang xe tới
              vẫn được giữ lại.
            </>
          }
          confirmLabel="Xoá"
          confirmTone="danger"
          loading={busyId === deletingCustomer.id}
          onClose={() => setDeletingCustomer(null)}
          onConfirm={() => void handleDeleteCustomer()}
        />
      )}
    </div>
  );
}

