import { useEffect, useState } from "react";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import Card from "../../components/Card";
import { useToast } from "../../components/Toast";
import { estimateApi } from "../../api/endpoints/workOrder";
import type { EstimateDecisionRequest, EstimateResponse } from "../../api/types";
import { formatFullVND } from "../../utils/format";

export default function EstimateReviewTab() {
  const toast = useToast();
  const [ids, setIds] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<EstimateResponse | null>(null);
  const [decisions, setDecisions] = useState<Record<string, "APPROVED" | "REJECTED">>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const pending = await estimateApi.getMyPending();
      const nextIds = pending.map((item) => item.id);
      setIds(nextIds);
      setSelectedId((current) => current && nextIds.includes(current) ? current : nextIds[0] ?? null);
      if (nextIds[0] && (!estimate || !nextIds.includes(estimate.id))) {
        setEstimate(await estimateApi.getMyEstimate(nextIds[0]));
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không tải được báo giá");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const selectEstimate = async (id: string) => {
    setSelectedId(id);
    setDecisions({});
    try {
      setEstimate(await estimateApi.getMyEstimate(id));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không tải được chi tiết báo giá");
    }
  };

  const submit = async () => {
    if (!estimate) return;
    const items = [
      ...estimate.serviceLines.filter((line) => line.status === "PENDING").map((line) => ({
        itemType: "SERVICE" as const, itemId: line.id, decision: decisions[line.id],
      })),
      ...estimate.partLines.filter((line) => line.status === "PENDING").map((line) => ({
        itemType: "PART" as const, itemId: line.id, decision: decisions[line.id],
      })),
    ];
    if (items.some((item) => !item.decision)) {
      toast.error("Vui lòng chọn duyệt hoặc từ chối cho tất cả hạng mục");
      return;
    }
    setSaving(true);
    try {
      const payload: EstimateDecisionRequest = { items: items as EstimateDecisionRequest["items"] };
      await estimateApi.decideMy(estimate.id, payload);
      toast.success("Đã gửi quyết định báo giá");
      setEstimate(null);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể gửi quyết định báo giá");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Card><div className="p-8 text-center text-sm text-ink-muted">Đang tải báo giá...</div></Card>;
  if (ids.length === 0) return <Card><div className="p-10 text-center"><p className="font-semibold mb-1">Không có báo giá chờ duyệt</p><p className="text-sm text-ink-muted">Báo giá mới sẽ xuất hiện ở đây khi xưởng gửi bạn xác nhận.</p></div></Card>;

  return (
    <div className="grid gap-4 lg:grid-cols-[250px_1fr]">
      <Card><div className="divide-y divide-ink/5">
        {ids.map((id) => <button key={id} onClick={() => void selectEstimate(id)} className={`w-full text-left p-4 text-sm ${selectedId === id ? "bg-primary/5 text-primary" : "hover:bg-bgsoft"}`}>
          Báo giá {id.slice(0, 8)}
        </button>)}
      </div></Card>
      {estimate && <Card><div className="p-5 space-y-5">
        <div className="flex justify-between gap-3"><div><h2 className="font-semibold text-lg">Báo giá {estimate.code}</h2><p className="text-xs text-ink-muted">{estimate.type === "INITIAL" ? "Báo giá ban đầu" : "Báo giá bổ sung"}</p></div><Badge tone="warning">Chờ duyệt</Badge></div>
        {estimate.note && (
          <section className="rounded-xl border border-primary/20 bg-primary/5 p-4">
            <h3 className="text-sm font-semibold mb-2">Ghi chú từ xưởng · Lý do đề xuất dịch vụ</h3>
            <p className="text-sm text-ink-light whitespace-pre-wrap break-words">{estimate.note}</p>
          </section>
        )}
        <div className="space-y-2">
          {estimate.serviceLines.map((line) => <DecisionRow key={line.id} id={line.id} name={line.snapshotName ?? "Dịch vụ"} detail="Dịch vụ" amount={line.totalPrice} value={decisions[line.id]} onChange={(value) => setDecisions((current) => ({ ...current, [line.id]: value }))} />)}
          {estimate.partLines.map((line) => <DecisionRow key={line.id} id={line.id} name={line.snapshotName ?? "Phụ tùng"} detail={`Phụ tùng · SL ${line.requestedQuantity}`} amount={line.totalPrice} value={decisions[line.id]} onChange={(value) => setDecisions((current) => ({ ...current, [line.id]: value }))} />)}
        </div>
        <div className="flex justify-between border-t border-ink/10 pt-4 font-semibold"><span>Tổng cộng</span><span className="text-primary">{formatFullVND(estimate.totalAmount)}</span></div>
        <Button onClick={() => void submit()} disabled={saving}>{saving ? "Đang gửi..." : "Gửi quyết định"}</Button>
      </div></Card>}
    </div>
  );
}

function DecisionRow({ id, name, detail, amount, value, onChange }: { id: string; name: string; detail: string; amount: number; value?: "APPROVED" | "REJECTED"; onChange: (value: "APPROVED" | "REJECTED") => void }) {
  // Kiểu segmented control: nút CHƯA chọn vẫn phải nhìn ra là nút bấm được
  // (viền + chữ cùng màu), nút ĐÃ chọn thì đảo thành nền đậm + chữ trắng.
  // Trước đây nút chưa chọn là nền trắng viền xám rất nhạt trên thẻ trắng nên
  // gần như vô hình, còn nút đã chọn dùng `bg-danger` không tồn tại trong
  // tailwind.config nên "Từ chối" mất chữ khi bấm.
  const optionClass = (selected: boolean, tone: "approve" | "reject") =>
    [
      "px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors",
      selected
        ? tone === "approve"
          ? "bg-success text-white border-success shadow-sm"
          : "bg-danger text-white border-danger shadow-sm"
        : tone === "approve"
          ? "bg-white text-success border-success/40 hover:bg-success-soft"
          : "bg-white text-danger border-danger/40 hover:bg-danger-soft",
    ].join(" ");
  return (
    <div className="border border-ink/8 rounded-xl p-3 flex flex-wrap items-center gap-3 justify-between">
      <div>
        <div className="font-medium">{name}</div>
        <div className="text-xs text-ink-muted">{detail} · {formatFullVND(amount)}</div>
      </div>
      <div className="flex gap-2">
        <button onClick={() => onChange("APPROVED")} className={optionClass(value === "APPROVED", "approve")}>Duyệt</button>
        <button onClick={() => onChange("REJECTED")} className={optionClass(value === "REJECTED", "reject")}>Từ chối</button>
      </div>
    </div>
  );
}
