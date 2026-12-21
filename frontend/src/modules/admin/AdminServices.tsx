import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  IconWrench,
  IconStar,
  IconClock,
  IconRefresh,
  IconPackage,
  IconPlus,
  IconShield,
} from "../../components/icons";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import {
  AdminTable,
  type AdminTableColumn,
  type AdminTableFilter,
  type AdminFormProps,
} from "../../components/AdminTable";
import { inventoryApi } from "../../api/endpoints/inventory";
import { hasTokenAuthority } from "../../api/session";
import type { CategoryResponse } from "../../api/types";
import { mapService } from "../../data/catalog";
import type { CatalogService } from "../../data/catalog";
import { GARAGE } from "../../config/garage";
import {
  formatCompactVND as compactVND,
} from "../../utils/format";
import { fetchAllPages } from "../../utils/pagination";
import ServiceCategoryManager, {
  useServiceCountByCategoryId,
  useHiddenServiceCountByCategoryId,
} from "./ServiceCategoryManager";
import ServiceCategoryEditor from "./ServiceCategoryEditor";

// =========================
// AdminServices - quản lý dịch vụ
// Nguồn dữ liệu: GET/POST/PUT/DELETE /api/services (inventory-service)
// Cần authority: SERVICE_READ (xem) / SERVICE_WRITE (ghi)
// =========================

const columns: AdminTableColumn<CatalogService>[] = [
  {
    key: "name",
    label: "Dịch vụ",
    render: (s) => (
      <div className="flex items-center gap-3">
        <img
          src={s.image}
          alt={s.name}
          className="w-10 h-10 rounded-lg object-cover shrink-0"
        />
        <div className="min-w-0">
          <Link
            to={`/admin/services/${s.id}`}
            className="font-semibold text-sm hover:text-primary line-clamp-1"
          >
            {s.name}
          </Link>
          <div className="text-xs text-ink-muted line-clamp-1">
            {s.code} · {GARAGE.name}
          </div>
        </div>
      </div>
    ),
  },
  {
    key: "category",
    label: "Danh mục",
    hideOnMobile: true,
    render: (s) => <Badge tone="default">{s.category}</Badge>,
  },
  {
    key: "duration",
    label: "Thời lượng",
    align: "center",
    hideOnMobile: true,
    render: (s) => (
      <div className="inline-flex items-center gap-1 text-sm text-ink-muted">
        <IconClock size={12} />~{s.durationMin} phút
      </div>
    ),
  },
  {
    key: "warranty",
    label: "Bảo hành",
    align: "center",
    hideOnMobile: true,
    render: (s) =>
      s.warrantyMonths > 0 ? (
        <div className="inline-flex items-center gap-1 text-sm text-ink-muted">
          <IconShield size={12} />{s.warrantyMonths} tháng
        </div>
      ) : (
        <span className="text-sm text-ink-muted">—</span>
      ),
  },
  {
    key: "price",
    label: "Giá mặc định",
    align: "right",
    render: (s) => (
      <div className="text-sm">
        <div className="font-semibold text-primary">
          {compactVND(s.priceFrom)}
        </div>
        {s.priceTo > s.priceFrom && (
          <div className="text-[10px] text-ink-muted">
            đến {compactVND(s.priceTo)}
          </div>
        )}
      </div>
    ),
  },
  {
    key: "bom",
    label: "Cấu hình theo xe",
    align: "center",
    hideOnMobile: true,
    render: (s) => (
      <Link
        to={`/admin/services/${s.id}?tab=pricings`}
        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        title="Quản lý giá theo xe và định mức phụ tùng"
      >
        <IconPackage size={12} />
        Giá & phụ tùng
      </Link>
    ),
  },
  {
    key: "status",
    label: "Trạng thái",
    align: "center",
    render: (s) =>
      s.isActive === false ? (
        <Badge tone="warning">Đã ẩn</Badge>
      ) : (
        <Badge tone="default">Bình thường</Badge>
      ),
  },
];

const filters: AdminTableFilter<CatalogService>[] = [
  { id: "inactive", label: "Đã ẩn", predicate: (s) => s.isActive === false },
];

/** Sinh mã dịch vụ từ tên (VD: "Thay dầu động cơ" → "SU-THAY-DAU-DONG-CO"). */
function generateCode(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toUpperCase();
  return `SV-${slug.slice(0, 25)}`;
}

export default function AdminServices() {
  const navigate = useNavigate();
  const [services, setServices] = useState<CatalogService[]>([]);
  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /** Chỉ admin có `SERVICE_WRITE` mới được bật/ẩn dịch vụ. */
  const canWrite = hasTokenAuthority("SERVICE_WRITE");

  /** Modal tạo nhóm dịch vụ, mở từ nút phụ cạnh dropdown "Danh mục". */
  const [categoryEditorOpen, setCategoryEditorOpen] = useState(false);
  /**
   * Nhóm được chọn sẵn khi mở form thêm dịch vụ.
   *
   * <p>Được set khi admin bấm "Thêm dịch vụ" ngay trong danh sách dịch vụ của
   * một nhóm (trong panel quản lý nhóm) → dropdown "Danh mục" hiện sẵn nhóm đó.
   */
  const [prefillCategoryName, setPrefillCategoryName] = useState<string | null>(
    null,
  );
  /**
   * Bộ đếm tín hiệu mở form thêm dịch vụ. Tăng lên mỗi khi admin bấm
   * "Thêm dịch vụ" từ trong danh sách dịch vụ của một nhóm → `AdminTable`
   * tự mở modal thêm với nhóm đã chọn sẵn.
   */
  const [addServiceSignal, setAddServiceSignal] = useState(0);
  /**
   * Callback của `AdminTable` để cập nhật option của dropdown sau khi tạo
   * nhóm mới. Lưu trong ref vì nó được truyền qua `form` (useMemo) và không
   * nên là dependency gây render lại.
   */
  const pendingCategorySync = useRef<
    ((options: { value: string; label: string }[]) => void) | null
  >(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [svcRes, catRes] = await Promise.all([
        fetchAllPages((page) =>
          inventoryApi.listServices({ page, size: 100, sortBy: "name" }),
        ),
        fetchAllPages((page) =>
          inventoryApi.listServiceCategories({ page, size: 100 }),
        ),
      ]);
      setServices((svcRes.items ?? []).map(mapService));
      setCategories(catRes.items ?? []);
    } catch (err) {
      setServices([]);
      setError(
        err instanceof Error
          ? err.message
          : "Không tải được danh sách dịch vụ từ máy chủ",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Tải lại RIÊNG danh sách nhóm dịch vụ.
   *
   * <p>Dùng sau khi thêm/sửa/xoá nhóm trong panel quản lý nhóm: không cần
   * tải lại toàn bộ danh sách dịch vụ (làm chậm và nhảy layout), chỉ đồng bộ
   * dropdown "Danh mục" trong form thêm/sửa dịch vụ.
   */
  const loadCategories = useCallback(async () => {
    try {
      const catRes = await fetchAllPages((page) =>
        inventoryApi.listServiceCategories({ page, size: 100 }),
      );
      setCategories(catRes.items ?? []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không tải được danh sách nhóm dịch vụ từ máy chủ",
      );
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Dịch vụ đang hoạt động xếp trước, dịch vụ đã ẩn dồn xuống cuối bảng.
   *
   * <p>Giữ nguyên thứ tự tên trong từng nhóm (partition ổn định) để danh sách
   * không nhảy lung tung mỗi lần bật/ẩn một dòng.
   */
  const sortedServices = useMemo(() => {
    const active = services.filter((s) => s.isActive !== false);
    const hidden = services.filter((s) => s.isActive === false);
    return [...active, ...hidden];
  }, [services]);

  /** Số dịch vụ của từng nhóm - để cảnh báo khi xoá nhóm còn dịch vụ. */
  const serviceCountByCategoryId = useServiceCountByCategoryId(services);

  /** Số dịch vụ đã ẩn của từng nhóm - để hiển thị "(+N ẩn)". */
  const hiddenServiceCountByCategoryId =
    useHiddenServiceCountByCategoryId(services);

  /** Tìm categoryId theo tên nhóm đã chọn trong form. */
  const resolveCategoryId = (name: string): string | undefined =>
    categories.find((c) => c.name === name)?.id;

  const form: AdminFormProps<CatalogService> = useMemo(
    () => ({
      addTitle: "Thêm dịch vụ mới",
      editTitle: "Chỉnh sửa dịch vụ",
      fields: [
        {
          key: "name",
          label: "Tên dịch vụ",
          type: "text",
          required: true,
          placeholder: "VD: Thay dầu động cơ",
        },
        {
          key: "category",
          label: "Danh mục",
          type: "select",
          required: true,
          options: categories.map((c) => ({ value: c.name, label: c.name })),
          // Nút phụ: tạo nhóm dịch vụ mới ngay tại chỗ, không phải rời trang
          // sang `/admin/categories`. Danh sách option dropdown được cập nhật
          // ngay sau khi tạo xong (không cần đóng/mở lại modal form).
          action: ({ onDone }) => (
            <Button
              type="button"
              variant="outline"
              size="sm"
              title="Tạo nhóm dịch vụ mới"
              onClick={() => {
                setCategoryEditorOpen(true);
                // Khi modal nhóm đóng lại, đồng bộ option của dropdown.
                pendingCategorySync.current = onDone;
              }}
            >
              <IconPlus size={14} />
              Thêm nhóm
            </Button>
          ),
        },
        {
          key: "durationMin",
          label: "Thời lượng mặc định (phút)",
          type: "number",
          required: true,
          placeholder: "30",
        },
        {
          key: "requiredTechs",
          label: "Số kỹ thuật viên",
          type: "number",
          required: true,
          placeholder: "1",
        },
        {
          key: "priceFrom",
          label: "Giá công mặc định (VNĐ)",
          type: "number",
          required: true,
          placeholder: "200000",
        },
        {
          key: "warrantyMonths",
          label: "Bảo hành (tháng)",
          type: "number",
          placeholder: "0",
          hint: "0 = không bảo hành. Hạn này được chụp lại khi thêm dịch vụ vào phiếu sửa chữa để cấp phiếu bảo hành.",
        },
        {
          key: "description",
          label: "Mô tả",
          type: "textarea",
          rows: 3,
          placeholder: "Mô tả dịch vụ...",
        },
        {
          key: "isActive",
          label: "Trạng thái hiển thị",
          type: "select",
          options: [
            { value: "true", label: "Bình thường" },
            { value: "false", label: "Đã ẩn" },
          ],
          modes: ["edit"],
          hint: "Dịch vụ 'Đã ẩn' sẽ không hiện với khách hàng.",
        },
      ],
      onSubmit: async (values, initial) => {
        const name = String(values.name ?? "").trim();
        if (!name) throw new Error("Vui lòng nhập tên dịch vụ.");

        const categoryName = String(values.category ?? "");
        const categoryId = resolveCategoryId(categoryName);
        if (!categoryId) {
          throw new Error(
            categoryName
              ? `Không tìm thấy nhóm dịch vụ "${categoryName}".`
              : "Vui lòng chọn nhóm dịch vụ.",
          );
        }

        const duration = Number(values.durationMin);
        const techs = Number(values.requiredTechs);
        const price = Number(values.priceFrom);
        if (!Number.isInteger(duration) || duration < 1) {
          throw new Error("Thời lượng phải là số nguyên lớn hơn 0.");
        }
        if (!Number.isInteger(techs) || techs < 1) {
          throw new Error("Số kỹ thuật viên phải là số nguyên lớn hơn 0.");
        }
        if (!Number.isFinite(price) || price < 0 || price > 9999999999.99 || Math.abs(price * 100 - Math.round(price * 100)) > 0.001) {
          throw new Error("Giá mặc định phải không âm, tối đa 10 chữ số nguyên và 2 chữ số thập phân.");
        }

        // Hạn bảo hành (tháng). Ô trống = không bảo hành (0).
        const warrantyRaw = String(values.warrantyMonths ?? "").trim();
        const warranty = warrantyRaw === "" ? 0 : Number(warrantyRaw);
        if (!Number.isInteger(warranty) || warranty < 0) {
          throw new Error("Số tháng bảo hành phải là số nguyên không âm.");
        }

        const payload = {
          categoryId,
          code: initial?.code || generateCode(name),
          name,
          description: String(values.description ?? "").trim() || null,
          duration_minutes: duration,
          required_techs: techs,
          baseLaborPrice: price,
          warranty_months: warranty,
          // Ô trạng thái chỉ có ở chế độ sửa → giữ nguyên giá trị cũ khi thêm.
          isActive:
            values.isActive === undefined
              ? (initial?.isActive ?? true)
              : String(values.isActive) === "true",
        };

        const saved = initial
          ? await inventoryApi.updateService(initial.id, payload)
          : await inventoryApi.createService(payload);

        // Trả về bản ghi đã lưu → AdminTable dùng nó làm dòng mới / dòng đã
        // sửa (id do server sinh, không phải id tạm ở client).
        if (!initial) navigate(`/admin/services/${saved.id}?tab=pricings`);
        return mapService(saved);
      },
    }),
    [categories, navigate],
  );

  const handleDelete = useCallback(
    async (row: CatalogService) => {
      // Backend xoá mềm (isActive = false) → trả về bản ghi đã ẩn để bảng
      // hiển thị trạng thái "Đã ẩn" thay vì mất hẳn dòng.
      await inventoryApi.deleteService(row.id);
      return { ...row, isActive: false };
    },
    [],
  );

  const handleDuplicate = useCallback(
    async (row: CatalogService) => {
      const name = `${row.name} (bản sao)`;
      const code = generateCode(name);
      if (code === row.code) {
        throw new Error("Mã dịch vụ trùng với bản ghi gốc.");
      }
      const saved = await inventoryApi.createService({
        categoryId: row.categoryId,
        code,
        name,
        description: row.description || null,
        duration_minutes: row.durationMin,
        required_techs: row.requiredTechs,
        baseLaborPrice: row.priceFrom,
        isActive: true,
      });
      return mapService(saved);
    },
    [],
  );

  /**
   * Bật/ẩn dịch vụ ngay tại bảng - không cần mở form sửa.
   *
   * <p>Backend `PUT /api/services/{id}` cần payload đầy đủ nên ta dựng lại từ
   * dòng hiện tại, chỉ đổi cờ `isActive`.
   */
  const handleToggleActive = useCallback(
    async (row: CatalogService, next: boolean) => {
      const saved = await inventoryApi.setServiceActive(row.id, next, {
        categoryId: row.categoryId,
        code: row.code,
        name: row.name,
        description: row.description || null,
        duration_minutes: row.durationMin,
        required_techs: row.requiredTechs,
        baseLaborPrice: row.priceFrom,
      });
      return mapService(saved);
    },
    [],
  );

  return (
    <div className="space-y-3">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <IconRefresh size={14} />
            Thử lại
          </Button>
        </div>
      )}

      <AdminTable
        title="Quản lý dịch vụ"
        subtitle={
          loading
            ? "Đang tải danh sách dịch vụ..."
            : `${services.length} dịch vụ đang được cung cấp`
        }
        icon={<IconWrench size={20} />}
        data={sortedServices}
        onRowsChange={setServices}
        columns={columns}
        searchKey="name"
        filters={filters}
        addLabel="Thêm dịch vụ"
        // Nhóm được chọn sẵn khi admin bấm "Thêm dịch vụ" từ trong 1 nhóm.
        initialValues={
          prefillCategoryName ? { category: prefillCategoryName } : undefined
        }
        openAddSignal={addServiceSignal}
        form={form}
        readOnly={!canWrite}
        onRefresh={() => void load()}
        refreshing={loading}
        onDelete={handleDelete}
        onDuplicate={(row) => void handleDuplicate(row)}
        toggleActive={
          canWrite
            ? {
                isActive: (row) => row.isActive !== false,
                toggle: (row, next) => handleToggleActive(row, next),
                hideLabel: "Ẩn dịch vụ",
                showLabel: "Hiện dịch vụ",
              }
            : undefined
        }
        emptyMessage={loading ? "Đang tải..." : "Chưa có dịch vụ nào."}
      />

      {/* ── Quản lý nhóm dịch vụ (ngay tại màn quản lý dịch vụ) ──────────────
          Nhóm dịch vụ là dữ liệu của backend (bảng `service_categories`).
          Panel này dùng API có sẵn nên không cần chờ backend làm thêm gì.
          Thêm nhóm mới ở đây giúp admin không phải rời trang sang
          `/admin/categories` mỗi khi gặp dịch vụ chưa có nhóm phù hợp. */}
      <ServiceCategoryManager
        categories={categories}
        onChange={setCategories}
        onReload={loadCategories}
        serviceCountByCategoryId={serviceCountByCategoryId}
        hiddenServiceCountByCategoryId={hiddenServiceCountByCategoryId}
        onAddService={(categoryName) => {
          setPrefillCategoryName(categoryName);
          // Tăng tín hiệu → `AdminTable` mở modal thêm dịch vụ với nhóm đã
          // chọn sẵn.
          setAddServiceSignal((n) => n + 1);
        }}
        onServicesChanged={load}
      />

      {/* ── Modal tạo nhóm dịch vụ (mở từ nút phụ cạnh dropdown "Danh mục") ──
          Sau khi tạo xong, danh sách option của dropdown được cập nhật ngay
          để admin chọn được nhóm vừa tạo mà không cần đóng/mở lại form. */}
      {categoryEditorOpen && (
        <ServiceCategoryEditor
          editing={null}
          onClose={() => setCategoryEditorOpen(false)}
          onSaved={(saved) => {
            // Functional update để luôn có danh sách nhóm MỚI NHẤT (state
            // `categories` trong closure có thể đã cũ).
            setCategories((prev) => {
              const next = prev.some((c) => c.id === saved.id)
                ? prev.map((c) => (c.id === saved.id ? saved : c))
                : [...prev, saved];

              // Đồng bộ option của dropdown "Danh mục" trong form thêm/sửa.
              pendingCategorySync.current?.(
                next.map((c) => ({ value: c.name, label: c.name })),
              );
              pendingCategorySync.current = null;

              return next;
            });
          }}
        />
      )}
    </div>
  );
}
