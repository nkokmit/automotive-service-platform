/**
 * Modal chi tiết + modal soạn thảo cho đơn nhập hàng (Purchase Order).
 *
 * Tách riêng khỏi `AdminPurchaseOrders.tsx` để file chính tập trung vào
 * bảng danh sách + điều phối trạng thái.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  IconCheck,
  IconClose,
  IconPlus,
  IconTrash,
  IconWarning,
} from "../../components/icons";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import Input from "../../components/Input";
import { FormModal, type AdminFormField } from "../../components/AdminTable";
import { inventoryApi } from "../../api/endpoints/inventory";
import type {
  CategoryResponse,
  PartResponse,
  PurchaseOrderResponse,
  SupplierResponse,
} from "../../api/types";
import { formatFullVND } from "../../utils/format";

export const PO_STATUS_LABEL: Record<string, string> = {
  DRAFT: "Nháp",
  APPROVED: "Đã duyệt",
  RECEIVED: "Đã nhập kho",
  CANCELED: "Đã huỷ",
};

export const PO_STATUS_TONE: Record<
  string,
  "default" | "primary" | "warning" | "accent"
> = {
  DRAFT: "default",
  APPROVED: "warning",
  RECEIVED: "accent",
  CANCELED: "default",
};

/** Đơn chỉ sửa được khi còn ở trạng thái DRAFT. */
export function canEditPo(status: string): boolean {
  return status === "DRAFT";
}

/** Đơn chỉ huỷ được khi DRAFT hoặc APPROVED (đã nhập kho thì không huỷ được). */
export function canCancelPo(status: string): boolean {
  return status === "DRAFT" || status === "APPROVED";
}

/** Đơn chỉ nhập kho được khi đã được duyệt. */
export function canReceivePo(status: string): boolean {
  return status === "APPROVED";
}

/** Bỏ dấu + bỏ ký tự không chữ/số để gõ "v"/"vi" vẫn ra "Vios". */
const loose = (v: string) =>
  v.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d").replace(/[^a-z0-9]/g, "");

/** Sinh SKU từ tên phụ tùng mới (khớp AdminParts.generateSku). */
function generateSku(name: string): string {
  const slug = name.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return `SP-${(slug || "PHU-TUNG").toUpperCase()}`;
}

// =========================
// Modal chi tiết
// =========================


export function PurchaseOrderDetailModal({
  order,
  canWrite,
  busy,
  onClose,
  onApprove,
  onCancel,
}: {
  order: PurchaseOrderResponse;
  canWrite: boolean;
  busy: boolean;
  onClose: () => void;
  onApprove: () => void;
  onCancel: () => void;
}) {
  const items = order.items ?? [];
  const total = Number(order.totalAmount ?? 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-start justify-between p-5 border-b border-ink/8 sticky top-0 bg-white">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2">
              {order.code}
              <Badge tone={PO_STATUS_TONE[order.status] ?? "default"}>
                {PO_STATUS_LABEL[order.status] ?? order.status}
              </Badge>
            </h3>
            <p className="text-xs text-ink-muted mt-1">
              Nhà cung cấp: {order.supplierName} · Ngày tạo:{" "}
              {new Date(order.createdAt).toLocaleString("vi-VN")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-bgsoft text-ink-muted"
          >
            <IconClose size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {order.note && (
            <div className="text-sm text-ink-light bg-bgsoft rounded-xl px-4 py-3">
              {order.note}
            </div>
          )}

          <div className="overflow-x-auto border border-ink/8 rounded-xl">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-muted uppercase bg-bgsoft/60">
                  <th className="font-medium px-3 py-2.5">Phụ tùng</th>
                  <th className="font-medium px-3 py-2.5 text-center">SL</th>
                  <th className="font-medium px-3 py-2.5 text-right">Giá nhập</th>
                  <th className="font-medium px-3 py-2.5 text-right">Thành tiền</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-ink-muted">
                      Đơn chưa có mặt hàng.
                    </td>
                  </tr>
                ) : (
                  items.map((it) => (
                    <tr key={it.id} className="border-t border-ink/5">
                      <td className="px-3 py-2.5">
                        <div className="font-medium">{it.partName}</div>
                        <div className="text-xs text-ink-muted">{it.partSku}</div>
                      </td>
                      <td className="px-3 py-2.5 text-center">{it.quantity}</td>
                      <td className="px-3 py-2.5 text-right">
                        {formatFullVND(Number(it.importPrice ?? 0))}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold">
                        {formatFullVND(Number(it.totalPrice ?? 0))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="border-t border-ink/8 bg-bgsoft/40">
                  <td colSpan={3} className="px-3 py-2.5 text-right font-semibold">
                    Tổng tiền
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold text-primary">
                    {formatFullVND(total)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {order.receivedAt && (
            <div className="flex items-center gap-2 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
              <IconCheck size={15} />
              Đã nhập kho lúc{" "}
              {new Date(order.receivedAt).toLocaleString("vi-VN")}
            </div>
          )}
        </div>

        {/* Footer - hành động theo trạng thái */}
        {canWrite && (
          <div className="p-5 border-t border-ink/8 flex gap-2 justify-end sticky bottom-0 bg-white">
            {canCancelPo(order.status) && (
              <Button variant="outline" onClick={onCancel} disabled={busy}>
                <IconClose size={14} />
                Huỷ đơn
              </Button>
            )}
            {order.status === "DRAFT" && (
              <Button onClick={onApprove} disabled={busy}>
                <IconCheck size={14} />
                Duyệt & nhập kho
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// =========================
// Modal soạn thảo đơn
// =========================

interface DraftLine {
  partId: string;
  quantity: number;
  importPrice: number;
}

export function PurchaseOrderEditor({
  order,
  suppliers,
  parts,
  categories,
  onPartsChanged,
  onClose,
  onSaved,
}: {
  /** Đơn đang sửa - null nghĩa là tạo mới. */
  order: PurchaseOrderResponse | null;
  suppliers: SupplierResponse[];
  parts: PartResponse[];
  categories: CategoryResponse[];
  /** Thêm phụ tùng mới vừa tạo vào danh sách chọn của đơn. */
  onPartsChanged: (part: PartResponse) => void;
  onClose: () => void;
  onSaved: (saved: PurchaseOrderResponse) => void;
}) {
  const [supplierId, setSupplierId] = useState(order?.supplierId ?? "");
  const [note, setNote] = useState(order?.note ?? "");
  const [lines, setLines] = useState<DraftLine[]>(
    order?.items?.map((it) => ({
      partId: it.partId,
      quantity: it.quantity,
      importPrice: Number(it.importPrice ?? 0),
    })) ?? [],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Text đang gõ trong ô chọn phụ tùng của từng dòng. */
  const [partQueries, setPartQueries] = useState<Record<number, string>>({});
  /** Text dùng để lọc danh sách (rỗng = hiện tất cả). */
  const [partSearch, setPartSearch] = useState<Record<number, string>>({});
  const [openPartBox, setOpenPartBox] = useState<number | null>(null);
  const partBoxes = useRef<Record<number, HTMLDivElement | null>>({});

  /** Form thêm phụ tùng mới (modal con, layout giống /admin/parts). */
  const [showPartForm, setShowPartForm] = useState(false);
  const [savingPart, setSavingPart] = useState(false);

  // Đóng dropdown phụ tùng khi click ra ngoài.
  useEffect(() => {
    if (openPartBox === null) return;
    const onDown = (e: MouseEvent) => {
      const box = partBoxes.current[openPartBox];
      if (box && !box.contains(e.target as Node)) setOpenPartBox(null);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [openPartBox]);

  const partOptions = useMemo(() => {
    const q = loose(partSearch[openPartBox ?? -1] ?? "");
    const list = q ? parts.filter((p) => loose(`${p.name} ${p.sku}`).includes(q)) : parts;
    return list.slice(0, 100);
  }, [parts, partQueries, openPartBox]);

  const pickPart = (index: number, part: PartResponse) => {
    setLine(index, {
      partId: part.id,
      importPrice: Number(part.sellingPrice ?? 0),
    });
    setPartQueries((prev) => ({ ...prev, [index]: `${part.name} (${part.sku})` }));
    setPartSearch((prev) => ({ ...prev, [index]: "" }));
    setOpenPartBox(null);
  };

  /** Tạo phụ tùng mới rồi tự chọn vào dòng đang mở (hoặc dòng đầu). */
  const handleCreatePart = async (values: Record<string, string | number>) => {
    const name = String(values.name ?? "").trim();
    if (!name) throw new Error("Vui lòng nhập tên phụ tùng.");
    const categoryId = String(values.categoryId ?? "");
    if (!categoryId) throw new Error("Vui lòng chọn nhóm phụ tùng.");

    setSavingPart(true);
    try {
      const created = await inventoryApi.createPart({
        categoryId,
        sku: generateSku(name),
        name,
        brand: String(values.brand ?? "").trim() || null,
        oemCode: String(values.oemCode ?? "").trim() || null,
        unit: String(values.unit ?? "").trim() || "cái",
        sellingPrice: Number(values.sellingPrice) || 0,
        minStockLevel: 0,
        isActive: true,
      });
      onPartsChanged(created);
      if (lines.length === 0) {
        setLines([{ partId: created.id, quantity: 1, importPrice: Number(created.sellingPrice ?? 0) }]);
        setPartQueries((prev) => ({ ...prev, [0]: `${created.name} (${created.sku})` }));
      } else {
        pickPart(lines.length - 1, created);
      }
      setShowPartForm(false);
      setError(null);
    } finally {
      setSavingPart(false);
    }
  };

  const newPartFields: AdminFormField[] = [
    { key: "name", label: "Tên sản phẩm", type: "text", required: true, placeholder: "VD: Lốp Michelin 205/55R16" },
    { key: "brand", label: "Thương hiệu", type: "text", placeholder: "Michelin" },
    { key: "oemCode", label: "Mã OEM", type: "text", placeholder: "56211" },
    {
      key: "categoryId", label: "Nhóm phụ tùng", type: "select", required: true,
      options: categories.map((c) => ({ value: c.id, label: c.name })),
    },
    { key: "unit", label: "Đơn vị tính", type: "text", required: true, placeholder: "cái" },
    { key: "sellingPrice", label: "Giá bán (VNĐ)", type: "number", required: true, placeholder: "500000" },
  ];

  const partById = useMemo(() => {
    const map = new Map<string, PartResponse>();
    for (const p of parts) map.set(p.id, p);
    return map;
  }, [parts]);

  const total = useMemo(
    () =>
      lines.reduce(
        (sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.importPrice) || 0),
        0,
      ),
    [lines],
  );

  const setLine = (index: number, patch: Partial<DraftLine>) => {
    setLines((prev) =>
      prev.map((l, i) => (i === index ? { ...l, ...patch } : l)),
    );
  };

  const addLine = () => {
    setLines((prev) => [...prev, { partId: "", quantity: 1, importPrice: 0 }]);
  };

  const removeLine = (index: number) => {
    setLines((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async () => {
    setError(null);

    if (!supplierId) {
      setError("Vui lòng chọn nhà cung cấp.");
      return;
    }
    if (lines.length === 0) {
      setError("Đơn nhập hàng phải có ít nhất một mặt hàng.");
      return;
    }

    const seen = new Set<string>();
    for (const l of lines) {
      if (!l.partId) {
        setError("Vui lòng chọn phụ tùng cho mọi dòng hàng.");
        return;
      }
      if (seen.has(l.partId)) {
        setError("Danh sách mặt hàng bị lặp phụ tùng.");
        return;
      }
      seen.add(l.partId);
      if (!Number(l.quantity) || Number(l.quantity) < 1) {
        setError("Số lượng phải lớn hơn 0.");
        return;
      }
      if (Number(l.importPrice) < 0) {
        setError("Giá nhập không được âm.");
        return;
      }
    }

    const payload = {
      // `code` chỉ gửi khi sửa đơn cũ - đơn mới để backend tự sinh mã
      // (PO-yyyyMMddHHmmss-XXXX).
      code: order?.code ?? undefined,
      supplierId,
      note: note.trim() || null,
      items: lines.map((l) => ({
        partId: l.partId,
        quantity: Number(l.quantity),
        importPrice: Number(l.importPrice),
      })),
    };

    setSaving(true);
    try {
      const saved = order
        ? await inventoryApi.updatePurchaseOrder(order.id, payload)
        : await inventoryApi.createPurchaseOrder(payload);
      onSaved(saved);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không lưu được đơn nhập hàng",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl w-full max-w-5xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between p-5 border-b border-ink/8 sticky top-0 bg-white">
          <h3 className="font-bold text-base">
            {order ? "Sửa đơn nhập hàng" : "Tạo đơn nhập hàng"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-bgsoft text-ink-muted"
          >
            <IconClose size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-start gap-2">
              <IconWarning size={15} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="text-sm font-medium text-ink mb-1.5 block">
              Nhà cung cấp <span className="text-red-500">*</span>
            </label>
            <select
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-ink/15 bg-white text-sm focus:border-primary focus:outline-none"
            >
              <option value="">-- Chọn nhà cung cấp --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5 gap-2 flex-wrap">
              <label className="text-sm font-medium text-ink">
                Mặt hàng <span className="text-red-500">*</span>
              </label>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setShowPartForm(true)}>
                  <IconPlus size={13} />
                  Thêm phụ tùng mới
                </Button>
                <Button variant="outline" size="sm" onClick={addLine}>
                  <IconPlus size={13} />
                  Thêm phụ tùng
                </Button>
              </div>
            </div>

            {lines.length === 0 ? (
              <div className="rounded-xl border border-dashed border-ink/15 py-6 text-center text-sm text-ink-muted">
                Chưa có mặt hàng. Bấm "Thêm phụ tùng" để bắt đầu.
              </div>
            ) : (
              <div className="space-y-2">
                {lines.map((l, i) => {
                  const part = partById.get(l.partId);
                  return (
                    <div
                      key={i}
                      className="grid grid-cols-1 lg:grid-cols-[minmax(260px,3fr)_minmax(100px,1fr)_minmax(130px,1.1fr)_minmax(150px,1.2fr)_auto] gap-3 items-start border border-ink/8 rounded-xl p-3 bg-bgsoft/20"
                    >
                      <div ref={(el) => { partBoxes.current[i] = el; }}>
                        <label className="text-[11px] text-ink-muted mb-1 block">
                          Phụ tùng (gõ tên hoặc SKU để tìm)
                        </label>
                        <div className="relative">
                          <input
                            value={partQueries[i] ?? (part ? `${part.name} (${part.sku})` : "")}
                            onChange={(e) => {
                              setPartQueries((prev) => ({ ...prev, [i]: e.target.value }));
                              setPartSearch((prev) => ({ ...prev, [i]: e.target.value }));
                              setLine(i, { partId: "" });
                              setOpenPartBox(i);
                            }}
                            onFocus={() => {
                              setOpenPartBox(i);
                              setPartQueries((prev) => ({
                                ...prev,
                                [i]: prev[i] ?? (part ? `${part.name} (${part.sku})` : ""),
                              }));
                            }}
                            placeholder="VD: nhớt, lọc gió, SKU..."
                            className="w-full h-11 px-2.5 rounded-lg border border-ink/15 bg-white text-sm focus:border-primary focus:outline-none"
                          />
                          {openPartBox === i && (
                            <div className="absolute z-20 left-0 right-0 top-[calc(100%+4px)] max-h-52 overflow-y-auto rounded-lg border border-ink/10 bg-white shadow-lg">
                              {partOptions.length === 0 ? (
                                <div className="px-3 py-2 text-sm text-ink-muted">Không tìm thấy phụ tùng.</div>
                              ) : partOptions.map((p) => (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => pickPart(i, p)}
                                  className="w-full text-left px-3 py-2 text-sm hover:bg-bgsoft/60"
                                >
                                  <span className="font-medium">{p.name}</span>
                                  <span className="text-ink-muted text-xs"> ({p.sku})</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="h-4 mt-1 text-[11px] text-ink-muted truncate">
                          {part ? `Tồn khả dụng: ${part.availableStock} ${part.unit}` : ""}
                        </div>
                      </div>
                      <div>
                        <label className="text-[11px] text-ink-muted mb-1 block">
                          Số lượng
                        </label>
                        <Input
                          type="number"
                          value={String(l.quantity)}
                          onChange={(e) =>
                            setLine(i, { quantity: Number(e.target.value) })
                          }
                        />
                        <div className="h-4 mt-1" />
                      </div>
                      <div>
                        <label className="text-[11px] text-ink-muted mb-1 block">
                          Giá bán (tham khảo)
                        </label>
                        <div className="h-11 px-3 flex items-center rounded-lg border border-ink/10 bg-bgsoft/40 text-sm text-ink-muted tabular-nums">
                          {part ? formatFullVND(Number(part.sellingPrice ?? 0)) : "—"}
                        </div>
                        <div className="h-4 mt-1" />
                      </div>
                      <div>
                        <label className="text-[11px] text-ink-muted mb-1 block">
                          Giá nhập (VNĐ)
                        </label>
                        <Input
                          type="number"
                          value={String(l.importPrice)}
                          onChange={(e) =>
                            setLine(i, { importPrice: Number(e.target.value) })
                          }
                        />
                        <div className="h-4 mt-1" />
                      </div>
                      <button
                        type="button"
                        onClick={() => removeLine(i)}
                        className="mt-6 p-2 rounded-md hover:bg-red-50 text-ink-muted hover:text-red-500"
                        title="Xoá dòng"
                      >
                        <IconTrash size={15} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="text-sm font-medium text-ink mb-1.5 block">
              Ghi chú
            </label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="Ghi chú cho đơn nhập hàng..."
              className="w-full px-3 py-2 rounded-xl border border-ink/15 bg-white text-sm focus:border-primary focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <span className="text-sm text-ink-muted mr-auto">
              Tổng:{" "}
              <strong className="text-primary text-base">
                {formatFullVND(total)}
              </strong>
            </span>
          </div>
        </div>

        <div className="p-5 border-t border-ink/8 flex gap-2 justify-end sticky bottom-0 bg-white">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Huỷ
          </Button>
          <Button onClick={() => void handleSubmit()} disabled={saving}>
            <IconCheck size={14} />
            {saving ? "Đang lưu..." : order ? "Cập nhật đơn" : "Tạo đơn"}
          </Button>
        </div>
      </div>

      {showPartForm && (
        <FormModal
          mode="add"
          title="Thêm phụ tùng mới"
          initial={null}
          fields={newPartFields}
          submitting={savingPart}
          onClose={() => setShowPartForm(false)}
          onSubmit={(values) => handleCreatePart(values)}
        />
      )}
    </div>
  );
}
