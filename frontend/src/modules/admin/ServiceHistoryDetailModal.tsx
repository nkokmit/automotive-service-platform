/**
 * `ServiceHistoryDetailModal` — xem chi tiết một bản ghi nhật ký bảo dưỡng.
 *
 * <p>Backend KHÔNG có endpoint lấy 1 bản ghi (`GET /api/service-history/{id}`),
 * nhưng DTO `ServiceHistoryResponse` đã chứa đầy đủ thông tin chi tiết
 * (biển số, hãng/dòng xe, khách hàng, ODO, garage, mô tả, workOrderId).
 * Nên modal này nhận luôn object đã có sẵn từ danh sách — không cần gọi API
 * riêng.
 *
 * <p>Nếu bản ghi đến từ một Work Order thì hiển thị nút mở chi tiết phiếu đó
 * (dùng chung modal `AdminWorkOrderDetail`).
 */
import { useState } from "react";
import {
  IconCalendar,
  IconCar,
  IconUsers,
  IconWrench,
  IconClock,
  IconArrowRight,
  IconNote,
  IconClose,
} from "../../components/icons";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import { workOrderApi } from "../../api/endpoints/workOrder";
import type { ServiceHistoryResponse, WorkOrderResponse } from "../../api/types";
import AdminWorkOrderDetail from "./AdminWorkOrderDetail";

const RECORD_TYPE_META: Record<
  string,
  { label: string; tone: "primary" | "accent" | "warning" }
> = {
  GARAGE_SERVICE: { label: "Hệ thống AutoCare", tone: "accent" },
  EXTERNAL_SERVICE: { label: "Garage ngoài", tone: "primary" },
  CUSTOMER_REPORTED: { label: "Khách tự báo", tone: "warning" },
};

function fmtDateTime(iso?: string | null) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export default function ServiceHistoryDetailModal({
  history,
  onClose,
}: {
  history: ServiceHistoryResponse;
  onClose: () => void;
}) {
  const meta = RECORD_TYPE_META[history.recordType] ?? {
    label: history.recordType,
    tone: "warning" as const,
  };

  /** Phiếu sửa chữa gốc — chỉ tải khi người dùng bấm "Xem phiếu sửa chữa". */
  const [workOrder, setWorkOrder] = useState<WorkOrderResponse | null>(null);
  const [showWorkOrder, setShowWorkOrder] = useState(false);
  const [loadingWo, setLoadingWo] = useState(false);
  const [woError, setWoError] = useState<string | null>(null);

  const openWorkOrder = async () => {
    if (!history.workOrderId) return;
    setLoadingWo(true);
    setWoError(null);
    try {
      const detail = await workOrderApi.getWorkOrder(history.workOrderId);
      setWorkOrder(detail);
      setShowWorkOrder(true);
    } catch (err) {
      setWoError(
        (err as Error).message || "Không tải được chi tiết phiếu sửa chữa",
      );
    } finally {
      setLoadingWo(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-ink/8 pb-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-lg">{history.summary}</h3>
                <Badge tone={meta.tone}>{meta.label}</Badge>
              </div>
              <p className="text-xs text-ink-muted mt-1">
                Ngày bảo dưỡng:{" "}
                <strong className="text-ink">
                  {fmtDateTime(history.serviceDate)}
                </strong>
                {history.garageName && <> · Garage: {history.garageName}</>}
              </p>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-bgsoft shrink-0"
              aria-label="Đóng"
            >
              <IconClose size={18} />
            </button>
          </div>

          {/* Mô tả chi tiết */}
          {history.description && (
            <div className="rounded-xl border border-ink/10 bg-bgsoft/40 p-4">
              <div className="text-xs font-semibold text-ink-muted mb-1.5 flex items-center gap-1.5">
                <IconNote size={13} /> Mô tả chi tiết
              </div>
              <p className="text-sm text-ink whitespace-pre-wrap">
                {history.description}
              </p>
            </div>
          )}

          {/* Phương tiện */}
          <section>
            <h4 className="text-sm font-bold mb-2.5 flex items-center gap-1.5">
              <IconCar size={15} className="text-primary" /> Phương tiện
            </h4>
            <div className="grid sm:grid-cols-2 gap-3">
              <InfoBox label="Biển số">
                {history.licensePlate ? (
                  <span className="font-mono font-bold text-primary bg-primary/10 px-2.5 py-1 rounded-lg text-xs">
                    {history.licensePlate}
                  </span>
                ) : (
                  <span className="text-ink-muted">—</span>
                )}
              </InfoBox>
              <InfoBox label="Hãng & dòng xe">
                {[history.vehicleMake, history.vehicleModel]
                  .filter(Boolean)
                  .join(" ") || (
                  <span className="text-ink-muted">—</span>
                )}
              </InfoBox>
            </div>
          </section>

          {/* Khách hàng & số km */}
          <section>
            <h4 className="text-sm font-bold mb-2.5 flex items-center gap-1.5">
              <IconUsers size={15} className="text-primary" /> Khách hàng & số km
            </h4>
            <div className="grid sm:grid-cols-2 gap-3">
              <InfoBox label="Người mang xe">
                {history.customerName || (
                  <span className="text-ink-muted">—</span>
                )}
              </InfoBox>
              <InfoBox label="Số km lúc bảo dưỡng">
                {history.odometerKm != null ? (
                  <span className="font-semibold text-ink">
                    {history.odometerKm.toLocaleString("vi-VN")} km
                  </span>
                ) : (
                  <span className="text-ink-muted">—</span>
                )}
              </InfoBox>
            </div>
          </section>

          {/* Thông tin hệ thống */}
          <section>
            <h4 className="text-sm font-bold mb-2.5 flex items-center gap-1.5">
              <IconClock size={15} className="text-primary" /> Thông tin hệ thống
            </h4>
            <div className="grid sm:grid-cols-2 gap-3">
              <InfoBox label="Ngày ghi nhận">
                <span className="text-sm text-ink">
                  {fmtDateTime(history.createdAt)}
                </span>
              </InfoBox>
              <InfoBox label="Loại bản ghi">
                <span className="text-sm text-ink">
                  {meta.label}
                </span>
              </InfoBox>
            </div>
          </section>

          {/* Liên kết phiếu sửa chữa */}
          {history.workOrderId && (
            <div className="rounded-xl border border-primary/25 bg-primary/5 p-4">
              <div className="text-xs font-semibold text-ink mb-1 flex items-center gap-1.5">
                <IconWrench size={13} /> Liên kết phiếu sửa chữa
              </div>
              <p className="text-xs text-ink-muted mb-3">
                Bản ghi này được tạo từ một phiếu sửa chữa trong hệ thống.
              </p>
              {woError && (
                <p className="text-xs text-red-500 mb-2">{woError}</p>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={loadingWo}
                onClick={() => void openWorkOrder()}
              >
                <IconArrowRight size={14} />
                {loadingWo ? "Đang tải..." : "Xem phiếu sửa chữa"}
              </Button>
            </div>
          )}

          <div className="flex justify-end pt-2 border-t border-ink/8">
            <Button variant="outline" onClick={onClose}>
              Đóng
            </Button>
          </div>
        </div>
      </div>

      {/* Modal phiếu sửa chữa — nằm trên modal nhật ký */}
      {showWorkOrder && workOrder && (
        <div className="fixed inset-0 z-[60]">
          <AdminWorkOrderDetail
            workOrderId={workOrder.id}
            onClose={() => setShowWorkOrder(false)}
          />
        </div>
      )}
    </>
  );
}

function InfoBox({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-ink/10 px-3.5 py-2.5">
      <div className="text-xs text-ink-muted mb-1">{label}</div>
      <div>{children}</div>
    </div>
  );
}
