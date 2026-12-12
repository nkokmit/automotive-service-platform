import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { IconArrowLeft, IconRefresh, IconWrench, IconEdit, IconTrash } from "../../components/icons";
import Button from "../../components/Button";
import Card from "../../components/Card";
import Input from "../../components/Input";
import AdminServiceBom from "./AdminServiceBom";
import { useToast } from "../../components/Toast";
import Pagination, { useClientPagination } from "../../components/Pagination";
import { inventoryApi } from "../../api/endpoints/inventory";
import { hasTokenAuthority } from "../../api/session";
import type { ServiceResponse, ServiceVehiclePricingResponse, ServiceQuoteResponse } from "../../api/types";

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
  // pricing form (editing immutable key)
  const [editingKey, setEditingKey] = useState<{ brand: string; model: string } | null>(null);
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [duration, setDuration] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"general" | "pricing" | "bom">("general");

  // quote preview
  const [qBrand, setQBrand] = useState("");
  const [qModel, setQModel] = useState("");
  const [quote, setQuote] = useState<ServiceQuoteResponse | null>(null);
  const [loadingQ, setLoadingQ] = useState(false);
  const [errorQ, setErrorQ] = useState<string | null>(null);
  const quoteReqId = useRef(0);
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
    setService(null); setPricings([]); setQuote(null); setErrorQ(null);
    quoteReqId.current++;
    serviceReqId.current++;
    pricingReqId.current++;
    setLoadingQ(false);
    setEditingKey(null); setBrand(""); setModel(""); setUnitPrice(""); setDuration("");
  }, [serviceId]);

  useEffect(() => { void loadService(); return () => { serviceReqId.current++; }; }, [loadService]);
  useEffect(() => { void loadPricings(); return () => { pricingReqId.current++; }; }, [loadPricings]);

  const fetchQuote = useCallback(async () => {
    if (!serviceId) return;
    const reqId = ++quoteReqId.current;
    if (qModel.trim() && qModel.trim().toUpperCase() !== "ALL" && (!qBrand.trim() || qBrand.trim().toUpperCase() === "ALL")) {
      setErrorQ("Vui lòng nhập hãng xe khi chọn dòng xe.");
      return;
    }
    setQuote(null); setLoadingQ(true); setErrorQ(null);
    try {
      const res = await inventoryApi.getServiceQuote(serviceId, { brand: qBrand || null, model: qModel || null });
      if (reqId !== quoteReqId.current) return;
      setQuote(res);
    } catch (e) {
      if (reqId !== quoteReqId.current) return;
      setErrorQ(e instanceof Error ? e.message : "Không tính được báo giá");
      setQuote(null);
    } finally {
      if (reqId === quoteReqId.current) setLoadingQ(false);
    }
  }, [serviceId, qBrand, qModel]);

  // invalidate quote on input change
  useEffect(() => { quoteReqId.current++; setQuote(null); setErrorQ(null); setLoadingQ(false); }, [qBrand, qModel]);

  const resetForm = () => { setEditingKey(null); setBrand(""); setModel(""); setUnitPrice(""); setDuration(""); };

  const startEdit = (p: ServiceVehiclePricingResponse) => {
    setEditingKey({ brand: p.brand, model: p.model });
    setBrand(p.brand); setModel(p.model); setUnitPrice(String(p.unitPrice)); setDuration(String(p.durationMinutes));
  };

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
    const b = (editingKey ? editingKey.brand : brand).trim();
    const mRaw = (editingKey ? editingKey.model : model).trim();
    if (!b || b.toUpperCase() === "ALL") { t.error("Hãng xe không được rỗng/ALL."); return; }
    const m = mRaw === "" ? "ALL" : mRaw;
    if (!editingKey) {
      const bb = brand.trim();
      if (!bb || bb.toUpperCase() === "ALL") { t.error("Hãng xe không được rỗng/ALL."); return; }
    }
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
      quoteReqId.current++;
      setQuote(null);
      t.success("Đã lưu giá theo xe");
    } catch (e) {
      t.error(e instanceof Error ? e.message : "Không lưu được");
    } finally { setBusy(false); }
  }, [serviceId, brand, model, unitPrice, duration, editingKey, loadPricings, t]);

  const handleDeletePricing = useCallback(async (p: ServiceVehiclePricingResponse) => {
    if (!serviceId) return;
    try {
      await inventoryApi.deleteServicePricing(serviceId, p.id);
      await loadPricings();
      quoteReqId.current++;
      setQuote(null);
      t.success("Đã xoá");
    } catch (e) {
      t.error(e instanceof Error ? e.message : "Không xoá được");
    }
  }, [serviceId, loadPricings, t]);

  const partsTotal = useMemo(() => {
    if (!quote) return 0;
    return quote.bomParts.reduce((s, p) => s + p.quantity * p.unitPrice, 0);
  }, [quote]);

  const fmt = (n: number) => new Intl.NumberFormat("vi-VN").format(n);

  // Phân trang phía client: 10 dòng giá theo xe/trang.
  const { page, setPage, pageSize, paged, total } = useClientPagination(pricings);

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
                <div className="pt-2 text-sm">
                  {canWrite ? <Link to="/admin/services" className="text-primary hover:underline">Chỉnh sửa tại danh sách dịch vụ</Link> : <span className="text-ink-muted">Không có quyền chỉnh sửa</span>}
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
              Giá công mặc định: <b>{service ? fmt(service.baseLaborPrice) : "-"} VNĐ</b> · {service?.duration_minutes ?? "-"} phút. Dùng khi không có giá theo xe khớp.
            </div>
          </Card>

          {canWrite && (
            <Card hover={false}>
              <div className="p-4">
                <div className="text-sm font-semibold mb-3">{editingKey ? `Sửa giá ${editingKey.brand} / ${editingKey.model}` : "Thêm giá theo xe"}</div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="text-xs text-ink-muted mb-1 block">Hãng xe</label>
                    <Input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="VD: Toyota" disabled={!!editingKey} />
                  </div>
                  <div>
                    <label className="text-xs text-ink-muted mb-1 block">Dòng xe (trống = ALL)</label>
                    <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder="ALL" disabled={!!editingKey} />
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
                  <Button onClick={() => void handleSavePricing()} disabled={busy}>Lưu</Button>
                  {editingKey && <Button variant="outline" onClick={resetForm}>Hủy</Button>}
                </div>
              </div>
            </Card>
          )}

          <Card hover={false}>
            {loadingP ? <div className="p-6 text-sm text-ink-muted">Đang tải...</div> :
              pricings.length === 0 ? <div className="p-6 text-sm text-ink-muted">Chưa có giá theo xe.</div> :
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-ink-muted uppercase border-b border-ink/8">
                    <th className="px-4 py-3">Hãng</th><th className="px-4 py-3">Dòng</th>
                    <th className="px-4 py-3 text-right">Đơn giá</th><th className="px-4 py-3 text-center">Thời lượng</th>
                    {canWrite && <th className="px-4 py-3 text-right">Hành động</th>}
                  </tr></thead>
                  <tbody>
                    {paged.map((p) => (
                      <tr key={p.id} className="border-b border-ink/5">
                        <td className="px-4 py-3">{p.brand}</td>
                        <td className="px-4 py-3">{p.model}</td>
                        <td className="px-4 py-3 text-right">{fmt(p.unitPrice)}</td>
                        <td className="px-4 py-3 text-center">{p.durationMinutes}</td>
                        {canWrite && (
                          <td className="px-4 py-3 text-right flex gap-1 justify-end">
                            <button onClick={() => startEdit(p)} className="p-1.5 rounded-md hover:bg-bgsoft text-ink-muted hover:text-primary" title="Sửa">
                              <IconEdit size={15}/>
                            </button>
                            <button onClick={() => void handleDeletePricing(p)} className="p-1.5 rounded-md hover:bg-red-50 text-ink-muted hover:text-red-500" title="Xoá">
                              <IconTrash size={15}/>
                            </button>
                          </td>
                        )}
                      </tr>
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

          {/* Quote preview */}
          <Card hover={false}>
            <div className="p-4 space-y-3">
              <div className="text-sm font-semibold">Xem trước báo giá</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div>
                  <label className="text-xs text-ink-muted mb-1 block">Hãng</label>
                  <Input value={qBrand} onChange={(e) => setQBrand(e.target.value)} />
                </div>
                <div>
                  <label className="text-xs text-ink-muted mb-1 block">Dòng</label>
                  <Input value={qModel} onChange={(e) => setQModel(e.target.value)} />
                </div>
                <Button onClick={() => void fetchQuote()} disabled={loadingQ}>Tính báo giá</Button>
              </div>
              {loadingQ && <div className="text-sm text-ink-muted">Đang tính...</div>}
              {errorQ && <div className="text-sm text-red-600">{errorQ}</div>}
              {quote && (
                <div className="space-y-2 text-sm">
                  <div>Giá công: <b>{fmt(quote.unitPrice)}</b> · Thời lượng: <b>{quote.durationMinutes}</b> · Nguồn giá: <b>{quote.pricingSource}</b> · Nguồn định mức: <b>{quote.bomSource}</b></div>
                  {quote.bomParts.length > 0 && (
                    <table className="w-full text-sm">
                      <thead><tr className="text-xs text-ink-muted uppercase border-b border-ink/8">
                        <th className="px-2 py-2 text-left">Phụ tùng</th><th className="px-2 py-2 text-center">SL</th>
                        <th className="px-2 py-2 text-right">Đơn giá</th><th className="px-2 py-2 text-right">Thành tiền</th>
                      </tr></thead>
                      <tbody>
                        {quote.bomParts.map((bp) => (
                          <tr key={bp.partId} className="border-b border-ink/5">
                            <td className="px-2 py-2">{bp.partName} ({bp.partSku})</td>
                            <td className="px-2 py-2 text-center">{bp.quantity}</td>
                            <td className="px-2 py-2 text-right">{fmt(bp.unitPrice)}</td>
                            <td className="px-2 py-2 text-right">{fmt(bp.quantity * bp.unitPrice)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  <div className="flex justify-between font-semibold">
                    <span>Tổng phụ tùng</span><span>{fmt(partsTotal)}</span>
                  </div>
                  <div className="text-xs text-ink-muted">
                    Giá và định mức phụ tùng được chọn độc lập theo thứ tự: đúng hãng/dòng xe → toàn bộ hãng → mặc định. Hệ thống chọn cả nhóm định mức phù hợp, không gộp phụ tùng giữa các mức. Giá công chưa gồm tiền phụ tùng.
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {tab === "bom" && (
        <AdminServiceBom embedded serviceIdOverride={serviceId} />
      )}
    </div>
  );
}
