import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { IconArrowLeft, IconRefresh, IconWrench, IconTrash, IconCheck, IconEdit } from "../../components/icons";
import Button from "../../components/Button";
import Card from "../../components/Card";
import Input from "../../components/Input";
import { FormModal, type AdminFormField } from "../../components/AdminTable";
import AdminServiceBom from "./AdminServiceBom";
import { useToast } from "../../components/Toast";
import Pagination, { useClientPagination } from "../../components/Pagination";
import { inventoryApi } from "../../api/endpoints/inventory";
import { hasTokenAuthority } from "../../api/session";
import {
  VEHICLE_BRAND_LIST,
  VEHICLE_BRAND_MODELS,
} from "../../utils/damagePricing";
import type { ServiceResponse, ServiceVehiclePricingResponse } from "../../api/types";

export default function AdminServiceDetail() {
  const { serviceId } = useParams<{ serviceId: string }>();
  const [searchParams] = useSearchParams();
  const t = useToast();
  const canWrite = hasTokenAuthority("SERVICE_WRITE");
  const [service, setService] = useState<ServiceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pricings, setPricings] = useState<ServiceVehiclePricingResponse[]>([]);
  const [loadingP, setLoadingP] = useState(true);
  const [errorP, setErrorP] = useState<string | null>(null);
  // pricing form (thêm mới - sửa đã chuyển thành inline trên từng dòng)
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [duration, setDuration] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"general" | "pricing" | "bom">("general");
  const [showEdit, setShowEdit] = useState(false);
  const [categories, setCategories] = useState<{ value: string; label: string }[]>([]);
  const [savingService, setSavingService] = useState(false);

  const serviceReqId = useRef(0);
  const pricingReqId = useRef(0);

  // honor ?tab=pricings
  useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "pricings" || t === "pricing") setTab("pricing");
    else if (t === "bom") setTab("bom");
  }, [searchParams]);

  const loadService = useCallback(async () => {
    if (!serviceId) return;
    const rid = ++serviceReqId.current;
    setLoading(true); setError(null);
    try {
      const res = await inventoryApi.getService(serviceId);
      if (rid !== serviceReqId.current) return;
      setService(res);
    } catch (e) {
      if (rid !== serviceReqId.current) return;
      setError(e instanceof Error ? e.message : "Không tải được dịch vụ");
    } finally {
      if (rid === serviceReqId.current) setLoading(false);
    }
  }, [serviceId]);

  // Load danh mục dịch vụ khi cần mở form sửa thông tin chung.
  useEffect(() => {
    if (!showEdit || categories.length) return;
    let alive = true;
    inventoryApi.listServiceCategories()
      .then((res) => {
        if (!alive) return;
        setCategories((res.items ?? []).map((c) => ({ value: c.id, label: c.name })));
      })
      .catch(() => { if (alive) setCategories([]); });
    return () => { alive = false; };
  }, [showEdit, categories.length]);

  const editFields: AdminFormField[] = useMemo(() => [
    { key: "name", label: "Tên dịch vụ", type: "text", required: true, placeholder: "VD: Bảo dưỡng điều hòa" },
    { key: "code", label: "Mã dịch vụ", type: "text", required: true, placeholder: "VD: BDAO-DIEUHOA-B71000" },
    { key: "categoryId", label: "Danh mục", type: "select", required: true, options: categories },
    { key: "baseLaborPrice", label: "Giá công cơ bản (VNĐ)", type: "number", required: true },
    { key: "duration_minutes", label: "Thời lượng (phút)", type: "number", required: true },
    { key: "required_techs", label: "Số kỹ thuật viên", type: "number", required: true },
    { key: "warranty_months", label: "Bảo hành (tháng)", type: "number" },
    { key: "isActive", label: "Trạng thái", type: "select", options: [
      { value: "true", label: "Bình thường" },
      { value: "false", label: "Đã ẩn" },
    ] },
    { key: "description", label: "Mô tả", type: "textarea", rows: 3 },
  ], [categories]);

  const submitServiceEdit = useCallback(async (values: Record<string, string | number>) => {
    if (!serviceId) return;
    setSavingService(true);
    try {
      await inventoryApi.updateService(serviceId, {
        name: String(values.name ?? "").trim(),
        code: String(values.code ?? "").trim(),
        categoryId: String(values.categoryId ?? ""),
        baseLaborPrice: Number(values.baseLaborPrice) || 0,
        duration_minutes: Number(values.duration_minutes) || 0,
        required_techs: Number(values.required_techs) || 0,
        warranty_months: Number(values.warranty_months) || 0,
        isActive: String(values.isActive) !== "false",
        description: String(values.description ?? "").trim() || null,
      });
      t.success("Đã cập nhật thông tin dịch vụ");
      setShowEdit(false);
      await loadService();
    } catch (e) {
      t.error(e instanceof Error ? e.message : "Không lưu được dịch vụ");
    } finally {
      setSavingService(false);
    }
  }, [serviceId, t, loadService]);

  const loadPricings = useCallback(async () => {
    if (!serviceId) return;
    const rid = ++pricingReqId.current;
    setLoadingP(true); setErrorP(null);
    try {
      const res = await inventoryApi.getServicePricings(serviceId);
      if (rid !== pricingReqId.current) return;
      setPricings(res ?? []);
    } catch (e) {
      if (rid !== pricingReqId.current) return;
      setErrorP(e instanceof Error ? e.message : "Không tải được giá theo xe");
    } finally {
      if (rid === pricingReqId.current) setLoadingP(false);
    }
  }, [serviceId]);

  // clear route data on switch
  useEffect(() => {
    setService(null); setPricings([]);
    serviceReqId.current++;
    pricingReqId.current++;
    setBrand(""); setModel(""); setUnitPrice(""); setDuration("");
  }, [serviceId]);

  useEffect(() => { void loadService(); return () => { serviceReqId.current++; }; }, [loadService]);
  useEffect(() => { void loadPricings(); return () => { pricingReqId.current++; }; }, [loadPricings]);

  const resetForm = () => { setBrand(""); setModel(""); setUnitPrice(""); setDuration(""); };

  const handleSavePricing = useCallback(async () => {
    if (!serviceId) return;
    const priceStr = unitPrice.trim();
    if (priceStr === "") { t.error("Vui lòng nhập đơn giá."); return; }
    const price = Number(priceStr);
    if (!Number.isFinite(price) || price < 0 || price > 9999999999.99) { t.error("Đơn giá không hợp lệ."); return; }
    if (!/^\d+(\.\d{0,2})?$/.test(priceStr)) { t.error("Đơn giá tối đa 2 chữ số thập phân."); return; }
    const durStr = duration.trim();
    if (durStr === "") { t.error("Vui lòng nhập thời lượng."); return; }
    const dur = Number(durStr);
    if (!Number.isInteger(dur) || dur < 0) { t.error("Thời lượng phải là số nguyên >= 0."); return; }
    const b = brand.trim();
    const mRaw = model.trim();
    if (!b || b.toUpperCase() === "ALL") { t.error("Hãng xe không được rỗng/ALL."); return; }
    const m = mRaw === "" ? "ALL" : mRaw;
    setBusy(true);
    try {
      await inventoryApi.upsertServicePricing(serviceId, {
        brand: b,
        model: m,
        unitPrice: price,
        durationMinutes: dur,
      });
      resetForm();
      await loadPricings();
      t.success("Đã lưu giá theo xe");
    } catch (e) {
      t.error(e instanceof Error ? e.message : "Không lưu được");
    } finally { setBusy(false); }
  }, [serviceId, brand, model, unitPrice, duration, loadPricings, t]);

  const handleDeletePricing = useCallback(async (p: ServiceVehiclePricingResponse) => {
    if (!serviceId) return;
    try {
      await inventoryApi.deleteServicePricing(serviceId, p.id);
      await loadPricings();
      t.success("Đã xoá");
    } catch (e) {
      t.error(e instanceof Error ? e.message : "Không xoá được");
    }
  }, [serviceId, loadPricings, t]);

  const fmt = (n: number) => new Intl.NumberFormat("vi-VN").format(n);

  // Tìm kiếm linh hoạt theo hãng/dòng + lọc nhanh + nhóm hãng (ý 3).
  const [priceSearch, setPriceSearch] = useState("");
  const [priceBrandFilter, setPriceBrandFilter] = useState("");
  // Các hãng có dòng giá - dùng cho chip lọc nhanh.
  const pricingBrands = useMemo(
    () => Array.from(new Set(pricings.map((p) => p.brand.toUpperCase()))).sort(),
    [pricings],
  );
  const normSearch = (v: string) =>
    v.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  /** "v"/"vi" → Vios, "cx5" → CX-5 (bỏ dấu, bỏ ký tự không chữ/số). */
  const matchesLoose = (haystack: string, q: string) => {
    const h = normSearch(haystack).replace(/[^a-z0-9]/g, "");
    return h.includes(q);
  };
  const filteredPricings = useMemo(() => {
    const q = normSearch(priceSearch).replace(/[^a-z0-9]/g, "");
    return pricings.filter((p) => {
      if (priceBrandFilter && p.brand.toUpperCase() !== priceBrandFilter) return false;
      if (!q) return true;
      return matchesLoose(p.brand + " " + p.model, q);
    });
  }, [pricings, priceSearch, priceBrandFilter]);
  const [openPriceBrands, setOpenPriceBrands] = useState<Set<string>>(new Set());
  const togglePriceBrand = (brand: string) =>
    setOpenPriceBrands((prev) => {
      const next = new Set(prev);
      if (next.has(brand)) next.delete(brand); else next.add(brand);
      return next;
    });
  /** Đang tìm/lọc thì tự bung nhóm để không phải bấm thêm lần nữa. */
  useEffect(() => {
    if (!priceSearch.trim() && !priceBrandFilter) {
      setOpenPriceBrands(new Set());
      return;
    }
    setOpenPriceBrands(new Set(filteredPricings.map((p) => p.brand.toUpperCase())));
  }, [priceSearch, priceBrandFilter, filteredPricings]);

  // Phân trang phía client: 10 dòng giá theo xe/trang.
  const { page, setPage, pageSize, paged, total } = useClientPagination(filteredPricings, {
    resetKey: `${priceSearch}|${priceBrandFilter}`,
  });
  /** Nhóm theo hãng, các dòng cùng hãng nằm trong một nhóm có thể bung ra. */
  const pagedGroups = useMemo(() => {
    const map = new Map<string, typeof paged>();
    for (const p of paged) {
      const key = p.brand.toUpperCase();
      const arr = map.get(key) ?? [];
      arr.push(p);
      map.set(key, arr);
    }
    return Array.from(map, ([brand, rows]) => ({
      brand,
      rows: [...rows].sort((a, b) => a.model.localeCompare(b.model)),
    })).sort((a, b) => a.brand.localeCompare(b.brand));
  }, [paged]);

  return (
    <div className="space-y-4">
      <Link to="/admin/services" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-primary">
        <IconArrowLeft size={14} /> Quay lại danh sách dịch vụ
      </Link>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={() => void loadService()}>
            <IconRefresh size={14} /> Thử lại
          </Button>
        </div>
      )}

      <div className="flex items-center gap-2 border-b border-ink/10">
        {(["general","pricing","bom"] as const).map((k) => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-4 py-2 text-sm font-medium ${tab===k ? "text-primary border-b-2 border-primary" : "text-ink-muted"}`}>
            {k === "general" ? "Thông tin chung" : k === "pricing" ? "Giá theo xe" : "Định mức phụ tùng"}
          </button>
        ))}
      </div>

      {tab === "general" && (
        <Card hover={false}>
          <div className="p-4 space-y-2">
            {loading ? <div className="text-sm text-ink-muted">Đang tải...</div> : service ? (
              <>
                <h1 className="text-2xl font-bold flex items-center gap-2"><IconWrench size={20}/>{service.name}</h1>
                <div className="text-sm text-ink-muted">{service.code} · {service.categoryName}</div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>Giá công cơ bản: <b>{fmt(service.baseLaborPrice)}</b></div>
                  <div>Thời lượng: <b>{service.duration_minutes} phút</b></div>
                  <div>Kỹ thuật viên: <b>{service.required_techs}</b></div>
                  <div>Trạng thái: <b>{service.isActive ? "Bình thường" : "Đã ẩn"}</b></div>
                </div>
                {service.description && <div className="text-sm mt-2">{service.description}</div>}
                <div className="pt-3">
                  {canWrite ? (
                    <Button size="sm" onClick={() => setShowEdit(true)}>
                      <IconEdit size={14} /> Chỉnh sửa dịch vụ
                    </Button>
                  ) : (
                    <span className="text-sm text-ink-muted">Không có quyền chỉnh sửa</span>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </Card>
      )}

      {tab === "pricing" && (
        <div className="space-y-4">
          {errorP && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-3">
              <span>{errorP}</span>
              <Button variant="outline" size="sm" onClick={() => void loadPricings()}>
                <IconRefresh size={14} /> Thử lại
              </Button>
            </div>
          )}

          <Card hover={false}>
            <div className="p-4 text-sm text-ink-muted">
              Giá dịch vụ mặc định: <b>{service ? fmt(service.baseLaborPrice) : "-"} VNĐ</b> · {service?.duration_minutes ?? "-"} phút.
            </div>
          </Card>

          {canWrite && (
            <Card hover={false}>
              <div className="p-4">
                <div className="text-sm font-semibold mb-3">Thêm giá theo xe</div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="text-xs text-ink-muted mb-1 block">Hãng xe</label>
                    <Input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="VD: Toyota" list="admin-pricing-brands" />
                    <datalist id="admin-pricing-brands">
                      {VEHICLE_BRAND_LIST.map((b) => <option key={b} value={b} />)}
                    </datalist>
                  </div>
                  <div>
                    <label className="text-xs text-ink-muted mb-1 block">Dòng xe (trống = ALL)</label>
                    <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder="ALL" list="admin-pricing-models" />
                    <datalist id="admin-pricing-models">
                      {(VEHICLE_BRAND_MODELS[brand.trim()] ?? []).map((m) => <option key={m} value={m} />)}
                    </datalist>
                  </div>
                  <div>
                    <label className="text-xs text-ink-muted mb-1 block">Đơn giá</label>
                    <Input type="number" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
                  </div>
                  <div>
                    <label className="text-xs text-ink-muted mb-1 block">Thời lượng (phút)</label>
                    <Input type="number" value={duration} onChange={(e) => setDuration(e.target.value)} />
                  </div>
                </div>
                <div className="mt-3 flex gap-2">
                  <Button onClick={() => void handleSavePricing()} disabled={busy}>Thêm giá</Button>
                </div>
              </div>
            </Card>
          )}

          <Card hover={false}>
            <div className="p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-end border-b border-ink/8">
              <div className="flex-1 min-w-0">
                <label className="text-xs text-ink-muted mb-1 block">Tìm hãng / dòng</label>
                <Input value={priceSearch} onChange={(e) => setPriceSearch(e.target.value)} placeholder="VD: toyota vios, cx5, vf8..." />
              </div>
              <div className="md:w-56">
                <label className="text-xs text-ink-muted mb-1 block">Lọc theo hãng</label>
                <select
                  value={priceBrandFilter}
                  onChange={(e) => setPriceBrandFilter(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-ink/15 bg-white text-sm"
                >
                  <option value="">Tất cả hãng</option>
                  {pricingBrands.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
            </div>
            {loadingP ? <div className="p-6 text-sm text-ink-muted">Đang tải...</div> :
              pricings.length === 0 ? <div className="p-6 text-sm text-ink-muted">Chưa có giá theo xe.</div> :
              filteredPricings.length === 0 ? <div className="p-6 text-sm text-ink-muted">Không khớp hãng/dòng đã tìm.</div> :
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-ink-muted uppercase border-b border-ink/8">
                    <th className="px-4 py-3">Hãng</th><th className="px-4 py-3">Dòng</th>
                    <th className="px-4 py-3 text-right">Đơn giá</th><th className="px-4 py-3 text-center">Thời lượng</th>
                    {canWrite && <th className="px-4 py-3 text-right">Hành động</th>}
                  </tr></thead>
                  <tbody>
                    {pagedGroups.map((group) => (
                      <FragmentGroup
                        key={group.brand}
                        brand={group.brand}
                        rows={group.rows}
                        expanded={openPriceBrands.has(group.brand)}
                        onToggle={() => togglePriceBrand(group.brand)}
                        canWrite={canWrite}
                        renderRow={(p) => (
                          <PricingRow
                            key={p.id}
                            row={p}
                            serviceId={serviceId}
                            canWrite={canWrite}
                            onSaved={() => void loadPricings()}
                            onDelete={(row) => void handleDeletePricing(row)}
                          />
                        )}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            }
            <Pagination
              page={page}
              pageSize={pageSize}
              totalItems={total}
              onPageChange={setPage}
              itemLabel="bảng giá xe"
            />
          </Card>

        </div>
      )}

      {tab === "bom" && (
        <AdminServiceBom embedded serviceIdOverride={serviceId} />
      )}

      {showEdit && service && (
        <FormModal
          mode="edit"
          title="Chỉnh sửa dịch vụ"
          initial={{
            ...service,
            isActive: service.isActive ? "true" : "false",
            warranty_months: service.warranty_months ?? 0,
          }}
          fields={editFields}
          submitting={savingService}
          onClose={() => setShowEdit(false)}
          onSubmit={(values) => void submitServiceEdit(values)}
        />
      )}
    </div>
  );
}

/** Một nhóm hãng trong bảng giá theo xe: bấm vào tên hãng để bung/đóng các dòng. */
function FragmentGroup({
  brand,
  rows,
  expanded,
  onToggle,
  canWrite,
  renderRow,
}: {
  brand: string;
  rows: ServiceVehiclePricingResponse[];
  expanded: boolean;
  onToggle: () => void;
  canWrite: boolean;
  renderRow: (p: ServiceVehiclePricingResponse) => React.ReactNode;
}) {
  return (
    <>
      <tr
        className="border-b border-ink/8 bg-bgsoft/40 cursor-pointer select-none"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onToggle}
      >
        <td className="px-4 py-2.5 font-semibold text-primary">
          <span className="inline-block w-4 text-xs">{expanded ? "▾" : "▸"}</span>
          {brand}
        </td>
        <td className="px-4 py-2.5 text-xs text-ink-muted">
          {rows.length} dòng giá
        </td>
        <td colSpan={canWrite ? 3 : 2} />
      </tr>
      {expanded && rows.map(renderRow)}
    </>
  );
}

/** Một dòng giá theo xe - bấm Sửa để nhập ngay tại dòng (như định mức phụ tùng). */
function PricingRow({
  row,
  serviceId,
  canWrite,
  onSaved,
  onDelete,
}: {
  row: ServiceVehiclePricingResponse;
  serviceId: string | undefined;
  canWrite: boolean;
  onSaved: () => void;
  onDelete: (p: ServiceVehiclePricingResponse) => void;
}) {
  const t = useToast();
  const [editing, setEditing] = useState(false);
  const [price, setPrice] = useState(String(row.unitPrice));
  const [duration, setDuration] = useState(String(row.durationMinutes));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setPrice(String(row.unitPrice));
    setDuration(String(row.durationMinutes));
  }, [row.unitPrice, row.durationMinutes]);

  const save = async () => {
    if (!serviceId) return;
    const priceStr = price.trim();
    if (!/^\d+(\.\d{0,2})?$/.test(priceStr) || Number(priceStr) < 0) {
      t.error("Đơn giá không hợp lệ (tối đa 2 chữ số thập phân).");
      return;
    }
    const dur = Number(duration.trim());
    if (!Number.isInteger(dur) || dur < 0) {
      t.error("Thời lượng phải là số nguyên >= 0.");
      return;
    }
    setBusy(true);
    try {
      // Khoá (brand, model) của dòng - chỉ đổi giá/thời lượng.
      await inventoryApi.upsertServicePricing(serviceId, {
        brand: row.brand,
        model: row.model,
        unitPrice: Number(priceStr),
        durationMinutes: dur,
      });
      setEditing(false);
      onSaved();
      t.success("Đã cập nhật giá theo xe");
    } catch (e) {
      t.error(e instanceof Error ? e.message : "Không lưu được");
    } finally {
      setBusy(false);
    }
  };

  return (
    <tr className="border-b border-ink/5">
      <td className="px-4 py-3 pl-8 text-ink-muted">{row.brand}</td>
      <td className="px-4 py-3">{row.model}</td>
      <td className="px-4 py-3 text-right">
        {editing ? (
          <input value={price} onChange={(e) => setPrice(e.target.value)}
            className="w-28 h-9 px-2 text-right rounded-lg border border-ink/15 bg-white text-sm focus:border-primary focus:outline-none" />
        ) : (
          <FmtPrice value={row.unitPrice} />
        )}
      </td>
      <td className="px-4 py-3 text-center">
        {editing ? (
          <input value={duration} onChange={(e) => setDuration(e.target.value)} type="number" min={0}
            className="w-20 h-9 px-2 text-center rounded-lg border border-ink/15 bg-white text-sm focus:border-primary focus:outline-none" />
        ) : (
          row.durationMinutes
        )}
      </td>
      {canWrite && (
        <td className="px-4 py-3 text-right whitespace-nowrap">
          {editing ? (
            <div className="flex items-center justify-end gap-1.5">
              <Button size="sm" disabled={busy} onClick={() => void save()}>
                <IconCheck size={12} /> Lưu
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing(false)}>Hủy</Button>
            </div>
          ) : (
            <div className="flex items-center justify-end gap-1">
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Sửa</Button>
              <button onClick={() => onDelete(row)} className="p-1.5 rounded-md hover:bg-red-50 text-ink-muted hover:text-red-500" title="Xoá">
                <IconTrash size={15} />
              </button>
            </div>
          )}
        </td>
      )}
    </tr>
  );
}

/** Bọc số tiền bằng component để dùng làm JSX trong PricingRow. */
function FmtPrice({ value }: { value: number }) {
  return <>{new Intl.NumberFormat("vi-VN").format(value)}</>;
}
