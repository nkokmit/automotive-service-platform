/**
 * AdminServiceBom — quản lý định mức phụ tùng (BOM) của một dịch vụ.
 */
import { useCallback, useEffect, useState } from "react";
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
import { inventoryApi } from "../../api/endpoints/inventory";
import { hasTokenAuthority } from "../../api/session";
import type { PartResponse, ServiceBomResponse, ServiceResponse } from "../../api/types";

const norm = (v: string | null | undefined) => (v?.trim().toUpperCase() || "ALL");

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

export default function AdminServiceBom() {
  const { serviceId } = useParams<{ serviceId: string }>();
  const t = useToast();

  const [service, setService] = useState<ServiceResponse | null>(null);
  const [bom, setBom] = useState<ServiceBomResponse[]>([]);
  const [parts, setParts] = useState<PartResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [partId, setPartId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState(false);

  const [filterBrand, setFilterBrand] = useState("");
  const [filterModel, setFilterModel] = useState("");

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
      setPartId(""); setQuantity(1); setNote(""); setBrand(""); setModel("");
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

  const filtered = bom.filter((r) => {
    const rb = norm(r.brand), rm = norm(r.model);
    if (filterBrand && rb !== norm(filterBrand)) return false;
    if (filterModel && rm !== norm(filterModel)) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <Link to="/admin/services" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-primary">
        <IconArrowLeft size={14} /> Quay lại danh sách dịch vụ
      </Link>
      <div>
        <h1 className="text-2xl md:text-3xl font-bold flex items-center gap-2">
          <span className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center"><IconPackage size={20} /></span>
          Định mức phụ tùng
        </h1>
        <p className="text-sm text-ink-muted mt-1">
          {loading ? "Đang tải..." : `${service?.name ?? "Dịch vụ"} · ${bom.length} phụ tùng trong định mức`}
        </p>
        <p className="text-xs text-ink-muted mt-1">
          BOM áp dụng theo cả nhóm: đúng hãng/dòng xe → toàn bộ hãng → mặc định (ALL/ALL). Xem chi tiết tại <Link to={`/admin/services/${serviceId}`} className="text-primary underline">trang chi tiết dịch vụ</Link>.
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
            <div className="grid grid-cols-1 sm:grid-cols-[2fr_1fr_1fr_1fr_2fr_auto] gap-3 items-end">
              <div>
                <label className="text-xs text-ink-muted mb-1 block">Phụ tùng</label>
                <select value={partId} onChange={(e) => setPartId(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-lg border border-ink/15 bg-white text-sm focus:border-primary focus:outline-none">
                  <option value="">-- Chọn phụ tùng --</option>
                  {parts.map((p) => (
                    <option key={p.id} value={p.id} disabled={usedPartIds.has(p.id)}>
                      {p.name} ({p.sku}){usedPartIds.has(p.id) ? " — đã có trong định mức" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-ink-muted mb-1 block">Hãng (ALL nếu trống)</label>
                <Input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="TOYOTA" />
              </div>
              <div>
                <label className="text-xs text-ink-muted mb-1 block">Dòng (ALL nếu trống)</label>
                <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder="VIOS" />
              </div>
              <div>
                <label className="text-xs text-ink-muted mb-1 block">SL mặc định</label>
                <Input type="number" value={String(quantity)} onChange={(e) => setQuantity(Number(e.target.value))} />
              </div>
              <div>
                <label className="text-xs text-ink-muted mb-1 block">Ghi chú</label>
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: bắt buộc dùng loại chính hãng" />
              </div>
              <Button onClick={() => void handleAdd()} disabled={busy}><IconPlus size={14} /> Thêm</Button>
            </div>
          </div>
        </Card>
      )}

      <Card hover={false}>
        <div className="p-4 flex gap-3 items-end">
          <div>
            <label className="text-xs text-ink-muted mb-1 block">Lọc hãng</label>
            <Input value={filterBrand} onChange={(e) => setFilterBrand(e.target.value)} placeholder="TOYOTA" />
          </div>
          <div>
            <label className="text-xs text-ink-muted mb-1 block">Lọc dòng</label>
            <Input value={filterModel} onChange={(e) => setFilterModel(e.target.value)} placeholder="VIOS" />
          </div>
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
                {filtered.map((row) => (
                  <tr key={row.id} className="border-b border-ink/5 hover:bg-bgsoft/40 transition-colors">
                    <td className="px-4 py-3 font-medium">{row.partName}</td>
                    <td className="px-4 py-3 text-xs text-ink-muted">{row.partSku}</td>
                    <td className="px-4 py-3">{norm(row.brand)}</td>
                    <td className="px-4 py-3">{norm(row.model)}</td>
                    <td className="px-4 py-3 text-center">
                      {canWrite ? <BomQtyCell row={row} onSave={(qty) => void handleUpdateQty(row, qty)} /> : <Badge tone="default">{row.default_quantity}</Badge>}
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-muted">
                      {editingId === row.id ? (
                        <Input value={editNote} onChange={(e) => setEditNote(e.target.value)} />
                      ) : (row.note || "—")}
                    </td>
                    {canWrite && (
                      <td className="px-4 py-3 text-right space-x-2">
                        {editingId === row.id ? (
                          <>
                            <Input className="inline-block w-20" value={editBrand} onChange={(e) => setEditBrand(e.target.value)} placeholder="brand" />
                            <Input className="inline-block w-20" value={editModel} onChange={(e) => setEditModel(e.target.value)} placeholder="model" />
                            <Button size="sm" onClick={() => void handleSaveEdit(row)}><IconCheck size={12} /></Button>
                            <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>Hủy</Button>
                          </>
                        ) : (
                          <>
                            <Button size="sm" variant="outline" onClick={() => { setEditingId(row.id); setEditNote(row.note || ""); setEditBrand(norm(row.brand)); setEditModel(norm(row.model)); }}>Sửa</Button>
                            <button onClick={() => void handleDelete(row)} className="p-1.5 rounded-md hover:bg-red-50 text-ink-muted hover:text-red-500" title="Gỡ khỏi định mức"><IconTrash size={15} /></button>
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-4 py-3 border-t border-ink/8 text-xs text-ink-muted flex items-center gap-2">
          <IconCheck size={12} /> Sửa số lượng mặc định rồi bấm ra ngoài ô nhập để lưu.
        </div>
      </Card>
    </div>
  );
}
