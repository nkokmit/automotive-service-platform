/**
 * AdminServiceBom - quản lý định mức phụ tùng (BOM) của một dịch vụ.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  IconArrowLeft,
  IconPackage,
  IconPlus,
  IconTrash,
  IconRefresh,
  IconCheck,
} from "../../components/icons";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import Card from "../../components/Card";
import Input from "../../components/Input";
import { useToast } from "../../components/Toast";
import Pagination, { useClientPagination } from "../../components/Pagination";
import { inventoryApi } from "../../api/endpoints/inventory";
import { hasTokenAuthority } from "../../api/session";
import {
  VEHICLE_BRAND_LIST,
  VEHICLE_BRAND_MODELS,
} from "../../utils/damagePricing";
import type { PartResponse, ServiceBomResponse, ServiceResponse } from "../../api/types";

const norm = (v: string | null | undefined) => (v?.trim().toUpperCase() || "ALL");

/** Bỏ dấu + bỏ ký tự không chữ/số để gõ "v"/"vi" vẫn ra "Vios". */
const loose = (v: string) =>
  v.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d").replace(/[^a-z0-9]/g, "");

function BomQtyCell({ row, onSave }: { row: ServiceBomResponse; onSave: (quantity: number) => void }) {
  const [value, setValue] = useState<number>(row.default_quantity ?? 1);
  const serverValue = row.default_quantity ?? 1;
  useEffect(() => setValue(serverValue), [serverValue]);
  const commit = () => {
    const next = Number(value);
    if (!Number.isInteger(next) || next < 1) { setValue(serverValue); return; }
    if (next !== serverValue) onSave(next);
  };
  return (
    <input type="number" min={1} value={String(value)}
      onChange={(e) => setValue(Number(e.target.value))}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }}
      className="w-20 h-9 px-2 text-center rounded-lg border border-ink/15 bg-white text-sm focus:border-primary focus:outline-none"
    />
  );
}

interface Props {
  /** Render inside the service detail page: hide the standalone page chrome. */
  embedded?: boolean;
  /** Override the route param when embedded. */
  serviceIdOverride?: string;
}

export default function AdminServiceBom({ embedded = false, serviceIdOverride }: Props = {}) {
  const params = useParams<{ serviceId: string }>();
  const serviceId = serviceIdOverride ?? params.serviceId;
  const t = useToast();

  const [service, setService] = useState<ServiceResponse | null>(null);
  const [bom, setBom] = useState<ServiceBomResponse[]>([]);
  const [parts, setParts] = useState<PartResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [partId, setPartId] = useState("");
  const [partQuery, setPartQuery] = useState("");
  const [partOpen, setPartOpen] = useState(false);
  const partBoxRef = useRef<HTMLDivElement>(null);
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState(false);

  const [bomSearch, setBomSearch] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNote, setEditNote] = useState("");
  const [editBrand, setEditBrand] = useState("");
  const [editModel, setEditModel] = useState("");

  const canWrite = hasTokenAuthority("SERVICE_WRITE");
  const canReadParts = hasTokenAuthority("PART_READ");

  const load = useCallback(async () => {
    if (!serviceId) return;
    setLoading(true);
    setError(null);
    try {
      const [svc, bomRes] = await Promise.all([
        inventoryApi.getService(serviceId),
        inventoryApi.getServiceBom(serviceId),
      ]);
      setService(svc);
      setBom(bomRes ?? []);
      if (canReadParts) {
        try {
          const partRes = await inventoryApi.listParts({ isActive: true, size: 100, sortBy: "name" });
          setParts(partRes.items ?? []);
        } catch { /* part lookup optional */ }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được định mức phụ tùng từ máy chủ");
    } finally {
      setLoading(false);
    }
  }, [serviceId, canReadParts]);

  useEffect(() => { void load(); }, [load]);

  const handleAdd = useCallback(async () => {
    if (!serviceId) return;
    if (!partId) { t.error("Vui lòng chọn phụ tùng."); return; }
    if (!Number.isInteger(Number(quantity)) || Number(quantity) < 1) { t.error("Số lượng mặc định phải lớn hơn 0."); return; }
    const b = norm(brand), m = norm(model);
    if (m !== "ALL" && b === "ALL") { t.error("Không được chọn dòng xe cụ thể khi chưa chọn hãng."); return; }
    // duplicate restriction per normalized brand/model
    const dup = bom.some((r) => r.partId === partId && norm(r.brand) === b && norm(r.model) === m);
    if (dup) { t.error("Phụ tùng này đã có trong định mức cho cùng hãng/dòng xe."); return; }
    setBusy(true);
    try {
      await inventoryApi.addServiceBomItem(serviceId, {
        partId,
        default_quantity: Number(quantity),
        note: note.trim() || null,
        brand: b,
        model: m,
      });
      setPartId(""); setPartQuery(""); setQuantity(1); setNote(""); setBrand(""); setModel("");
      await load();
      t.success("Đã thêm phụ tùng vào định mức");
    } catch (err) {
      t.error(err instanceof Error ? err.message : "Không thêm được vào định mức");
    } finally {
      setBusy(false);
    }
  }, [serviceId, partId, quantity, note, brand, model, bom, load, t]);

  const handleUpdateQty = useCallback(async (row: ServiceBomResponse, nextQty: number) => {
    if (!serviceId) return;
    if (!Number.isInteger(nextQty) || nextQty < 1) { t.error("Số lượng mặc định phải lớn hơn 0."); return; }
    try {
      await inventoryApi.updateServiceBomItem(serviceId, row.id, {
        default_quantity: nextQty,
        note: row.note,
        brand: norm(row.brand),
        model: norm(row.model),
      });
      await load();
    } catch (err) {
      t.error(err instanceof Error ? err.message : "Không cập nhật được định mức");
    }
  }, [serviceId, load, t]);

  const handleSaveEdit = useCallback(async (row: ServiceBomResponse) => {
    if (!serviceId) return;
    const b = norm(editBrand), m = norm(editModel);
    if (m !== "ALL" && b === "ALL") { t.error("Không được chọn dòng xe cụ thể khi chưa chọn hãng."); return; }
    try {
      await inventoryApi.updateServiceBomItem(serviceId, row.id, {
        default_quantity: row.default_quantity,
        note: editNote.trim() || null,
        brand: b,
        model: m,
      });
      setEditingId(null);
      await load();
      t.success("Đã cập nhật định mức");
    } catch (err) {
      t.error(err instanceof Error ? err.message : "Không cập nhật được định mức");
    }
  }, [serviceId, editNote, editBrand, editModel, load, t]);

  const handleDelete = useCallback(async (row: ServiceBomResponse) => {
    if (!serviceId) return;
    try {
      await inventoryApi.deleteServiceBomItem(serviceId, row.id);
      await load();
      t.success("Đã gỡ phụ tùng khỏi định mức");
    } catch (err) {
      t.error(err instanceof Error ? err.message : "Không gỡ được khỏi định mức");
    }
  }, [serviceId, load, t]);

  const usedPartIds = new Set(bom
    .filter((row) => norm(row.brand) === norm(brand) && norm(row.model) === norm(model))
    .map((row) => row.partId));

  /** Label hiển thị của một phụ tùng trong combobox. */
  const partLabel = (p: PartResponse) => `${p.name} (${p.sku})`;

  /** Gõ tên hoặc SKU (kể cả "v"/"vi") đều lọc được phụ tùng. */
  const partOptions = useMemo(() => {
    const q = loose(partQuery);
    const list = q
      ? parts.filter((p) => loose(`${p.name} ${p.sku}`).includes(q))
      : parts;
    return list.slice(0, 100);
  }, [parts, partQuery]);

  // Đóng dropdown khi click ra ngoài ô chọn phụ tùng.
  useEffect(() => {
    if (!partOpen) return;
    const onDown = (e: MouseEvent) => {
      if (partBoxRef.current && !partBoxRef.current.contains(e.target as Node)) setPartOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [partOpen]);

  /**
   * Tìm chung theo phụ tùng / SKU / hãng / dòng - gõ "v" hoặc "vi" vẫn ra
   * Vios. Không còn 2 ô lọc hãng/dòng riêng lẻ.
   */
  const filtered = useMemo(() => {
    const q = loose(bomSearch);
    if (!q) return bom;
    return bom.filter((r) =>
      loose(`${r.partName} ${r.partSku ?? ""} ${norm(r.brand)} ${norm(r.model)}`).includes(q),
    );
  }, [bom, bomSearch]);

  // Phân trang phía client: 10 dòng định mức/trang.
  const { page, setPage, pageSize, paged, total } = useClientPagination(filtered, {
    resetKey: bomSearch,
  });
  /** Gộp theo hãng/dòng; nhấn vào nhóm để bung ra các phụ tùng. */
  const groups = useMemo(() => {
    const map = new Map<string, ServiceBomResponse[]>();
    for (const r of paged) {
      const key = `${norm(r.brand)} / ${norm(r.model)}`;
      const arr = map.get(key) ?? [];
      arr.push(r);
      map.set(key, arr);
    }
    return Array.from(map, ([key, rows]) => ({
      key,
      rows: [...rows].sort((a, b) =>
        (a.partName || "").localeCompare(b.partName || "") ||
        (a.partSku || "").localeCompare(b.partSku || ""),
      ),
    })).sort((a, b) => a.key.localeCompare(b.key));
  }, [paged]);
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const toggleGroup = (key: string) =>
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  /** Đang tìm thì tự bung nhóm; xoá tìm kiếm thì gập lại. */
  useEffect(() => {
    if (!bomSearch.trim()) {
      setOpenGroups(new Set());
      return;
    }
    setOpenGroups(new Set(filtered.map((r) => `${norm(r.brand)} / ${norm(r.model)}`)));
  }, [bomSearch, filtered]);

  return (
    <div className="space-y-4">
      {!embedded && (
        <Link to="/admin/services" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-primary">
          <IconArrowLeft size={14} /> Quay lại danh sách dịch vụ
        </Link>
      )}
      <div>
        {embedded ? (
          <div className="flex items-center gap-2 text-sm font-semibold">
            <span className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center"><IconPackage size={16} /></span>
            Định mức phụ tùng
            <span className="text-xs font-normal text-ink-muted">
              {loading ? "· Đang tải..." : `· ${bom.length} phụ tùng`}
            </span>
          </div>
        ) : (
          <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2">
            <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center"><IconPackage size={20} /></span>
            Định mức phụ tùng
          </h1>
        )}
        <p className="text-sm text-ink-muted mt-1">
          {loading ? "Đang tải..." : `${service?.name ?? "Dịch vụ"} · ${bom.length} phụ tùng trong định mức`}
        </p>
        <p className="text-xs text-ink-muted mt-1">
          
          {!embedded && <> Xem chi tiết tại <Link to={`/admin/services/${serviceId}`} className="text-primary underline">trang chi tiết dịch vụ</Link>.</>}
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <Button variant="outline" size="sm" onClick={() => void load()}><IconRefresh size={14} /> Thử lại</Button>
        </div>
      )}

      {canWrite && (
        <Card hover={false}>
          <div className="p-4">
            <div className="text-sm font-semibold mb-3">Thêm phụ tùng</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-2 lg:col-span-4 min-w-0" ref={partBoxRef}>
                <label className="text-xs text-ink-muted mb-1 block">Phụ tùng (gõ tên hoặc SKU để tìm)</label>
                <div className="relative">
                  <input
                    value={partQuery}
                    onChange={(e) => {
                      setPartQuery(e.target.value);
                      setPartId("");
                      setPartOpen(true);
                    }}
                    onFocus={() => setPartOpen(true)}
                    placeholder="VD: nhớt, lọc gió, SKU..."
                    className="w-full h-11 px-2.5 rounded-xl border border-ink/15 bg-white text-sm focus:border-primary focus:outline-none"
                  />
                  {partOpen && (
                    <div className="absolute z-20 left-0 right-0 top-[calc(100%+4px)] max-h-60 overflow-y-auto rounded-xl border border-ink/10 bg-white shadow-lg">
                      {partOptions.length === 0 ? (
                        <div className="px-3 py-2.5 text-sm text-ink-muted">Không tìm thấy phụ tùng.</div>
                      ) : partOptions.map((p) => {
                        const used = usedPartIds.has(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            disabled={used}
                            onClick={() => {
                              setPartId(p.id);
                              setPartQuery(partLabel(p));
                              setPartOpen(false);
                            }}
                            className={`w-full text-left px-3 py-2 text-sm hover:bg-bgsoft/60 transition-colors ${used ? "opacity-50 cursor-not-allowed" : ""}`}
                          >
                            <span className="font-medium">{p.name}</span>
                            <span className="text-ink-muted text-xs"> ({p.sku})</span>
                            {used && <span className="block text-xs text-ink-muted">đã có trong định mức</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
              <div className="lg:col-span-2">
                <label className="text-xs text-ink-muted mb-1 block">Hãng (ALL nếu trống)</label>
                <Input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="TOYOTA" list="admin-bom-brands" />
                <datalist id="admin-bom-brands">
                  {VEHICLE_BRAND_LIST.map((b) => <option key={b} value={b} />)}
                </datalist>
              </div>
              <div className="lg:col-span-2">
                <label className="text-xs text-ink-muted mb-1 block">Dòng (ALL nếu trống)</label>
                <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder="VIOS" list="admin-bom-models" />
                <datalist id="admin-bom-models">
                  {(VEHICLE_BRAND_MODELS[brand.trim()] ?? []).map((m) => <option key={m} value={m} />)}
                </datalist>
              </div>
              <div className="lg:col-span-2">
                <label className="text-xs text-ink-muted mb-1 block">SL mặc định</label>
                <Input type="number" min={1} value={String(quantity)} onChange={(e) => setQuantity(Number(e.target.value))} />
              </div>
              <div className="sm:col-span-2 lg:col-span-2">
                <label className="text-xs text-ink-muted mb-1 block">Ghi chú</label>
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: chính hãng" />
              </div>
              <div className="sm:col-span-2 lg:col-span-12 flex justify-end">
                <Button onClick={() => void handleAdd()} disabled={busy}><IconPlus size={14} /> Thêm</Button>
              </div>
            </div>
          </div>
        </Card>
      )}

      <Card hover={false}>
        <div className="p-4">
          <label className="text-xs text-ink-muted mb-1 block">
            Tìm phụ tùng / hãng / dòng
          </label>
          <Input
            value={bomSearch}
            onChange={(e) => setBomSearch(e.target.value)}
            placeholder="VD: lọc nhớt toyota vios, cx5, vf8..."
          />
        </div>
      </Card>

      <Card hover={false}>
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-ink-muted">{loading ? "Đang tải..." : "Dịch vụ này chưa có định mức phụ tùng."}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-muted uppercase border-b border-ink/8">
                  <th className="font-medium px-4 py-3">Phụ tùng</th>
                  <th className="font-medium px-4 py-3">SKU</th>
                  <th className="font-medium px-4 py-3">Hãng</th>
                  <th className="font-medium px-4 py-3">Dòng</th>
                  <th className="font-medium px-4 py-3 text-center">SL mặc định</th>
                  <th className="font-medium px-4 py-3">Ghi chú</th>
                  {canWrite && <th className="font-medium px-4 py-3 text-right">Hành động</th>}
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => (
                  <FragmentGroupRows
                    key={group.key}
                    group={group}
                    expanded={openGroups.has(group.key)}
                    canWrite={canWrite}
                    onToggle={() => toggleGroup(group.key)}
                    renderRow={(row) => (
                      <tr key={row.id} className="border-b border-ink/5 hover:bg-bgsoft/40 transition-colors">
                    <td className="px-4 py-3 font-medium min-w-[180px] max-w-[280px]">{row.partName}</td>
                    <td className="px-4 py-3 text-xs text-ink-muted whitespace-nowrap">{row.partSku}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{norm(row.brand)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{norm(row.model)}</td>
                    <td className="px-4 py-3 text-center">
                      {canWrite ? <BomQtyCell row={row} onSave={(qty) => void handleUpdateQty(row, qty)} /> : <Badge tone="default">{row.default_quantity}</Badge>}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-muted">
                      {editingId === row.id ? (
                        <Input value={editNote} onChange={(e) => setEditNote(e.target.value)} />
                      ) : (row.note || "-")}
                    </td>
                    {canWrite && (
                      <td className="px-4 py-3 text-right">
                        {editingId === row.id ? (
                          <div className="flex items-center justify-end gap-2 flex-wrap">
                            <input value={editBrand} onChange={(e) => setEditBrand(e.target.value)} placeholder="Hãng" list="admin-bom-edit-brands"
                              className="w-24 h-9 px-2 rounded-lg border border-ink/15 bg-white text-sm focus:border-primary focus:outline-none" />
                            <datalist id="admin-bom-edit-brands">
                              {VEHICLE_BRAND_LIST.map((b) => <option key={b} value={b} />)}
                            </datalist>
                            <input value={editModel} onChange={(e) => setEditModel(e.target.value)} placeholder="Dòng" list="admin-bom-edit-models"
                              className="w-24 h-9 px-2 rounded-lg border border-ink/15 bg-white text-sm focus:border-primary focus:outline-none" />
                            <datalist id="admin-bom-edit-models">
                              {(VEHICLE_BRAND_MODELS[editBrand.trim()] ?? []).map((m) => <option key={m} value={m} />)}
                            </datalist>
                            <Button size="sm" onClick={() => void handleSaveEdit(row)}><IconCheck size={12} /></Button>
                            <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>Hủy</Button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-1">
                            <Button size="sm" variant="outline" onClick={() => { setEditingId(row.id); setEditNote(row.note || ""); setEditBrand(norm(row.brand)); setEditModel(norm(row.model)); }}>Sửa</Button>
                            <button onClick={() => void handleDelete(row)} className="p-1.5 rounded-md hover:bg-red-50 text-ink-muted hover:text-red-500" title="Gỡ khỏi định mức"><IconTrash size={15} /></button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                      )}
                    />
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={total}
          onPageChange={setPage}
          itemLabel="dòng định mức"
        />
        
      </Card>
    </div>
  );
}

/** Nhóm hãng/dòng trong bảng định mức: bấm vào nhóm để bung các phụ tùng. */
function FragmentGroupRows({
  group,
  expanded,
  canWrite,
  onToggle,
  renderRow,
}: {
  group: { key: string; rows: ServiceBomResponse[] };
  expanded: boolean;
  canWrite: boolean;
  onToggle: () => void;
  renderRow: (row: ServiceBomResponse) => React.ReactNode;
}) {
  return (
    <>
      <tr
        className="border-b border-ink/8 bg-bgsoft/40 cursor-pointer select-none"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onToggle}
      >
        <td className="px-4 py-2.5 font-semibold text-primary" colSpan={2}>
          <span className="inline-block w-4 text-xs">{expanded ? "▾" : "▸"}</span>
          {group.key}
        </td>
        <td className="px-4 py-2.5 text-xs text-ink-muted" colSpan={canWrite ? 5 : 4}>
          {group.rows.length} phụ tùng
        </td>
      </tr>
      {expanded && group.rows.map(renderRow)}
    </>
  );
}
