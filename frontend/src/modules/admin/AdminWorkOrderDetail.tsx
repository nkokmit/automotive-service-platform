/**
 * AdminWorkOrderDetail - chi tiết phiếu sửa chữa + vòng đời estimate.
 *
 * Nguồn dữ liệu (work-order-service):
 *  - GET    /api/work-orders/{id}                     → chi tiết phiếu
 *  - POST   /api/work-orders/{id}/start-diagnosis     → CREATED → DIAGNOSING
 *  - POST   /api/work-orders/{id}/complete            → IN_PROGRESS → COMPLETED
 *  - POST   /api/work-orders/{id}/cancel              → huỷ phiếu
 *  - GET    /api/work-orders/{id}/estimates           → danh sách báo giá
 *  - POST   /api/work-orders/{id}/estimates           → tạo báo giá
 *  - GET    /api/estimates/{id}                       → chi tiết báo giá
 *  - POST   /api/estimates/{id}/services              → thêm dịch vụ
 *  - DELETE /api/estimates/{id}/services/{lineId}     → gỡ dịch vụ
 *  - POST   /api/estimates/{id}/parts                 → thêm phụ tùng
 *  - DELETE /api/estimates/{id}/parts/{lineId}        → gỡ phụ tùng
 *  - POST   /api/estimates/{id}/submit                → gửi duyệt
 *  - PATCH  /api/estimates/{id}/decision              → ghi nhận quyết định
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  IconClose,
  IconRefresh,
  IconWarning,
  IconCheck,
  IconTrash,
  IconPlus,
  IconWrench,
  IconPackage,
  IconArrowRight,
  IconActivity,
  IconClock,
  IconUsers,
  IconCash,
} from "../../components/icons";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import { useToast } from "../../components/Toast";
import {
  estimateApi,
  workOrderApi,
  workOrderPartApi,
  workOrderServiceLineApi,
} from "../../api/endpoints/workOrder";
import { inventoryApi } from "../../api/endpoints/inventory";
import { billingApi } from "../../api/endpoints/billing";
import { parseDamageImageUrls } from "../../utils/damagePricing";
import { staffApi } from "../../api/endpoints/staff";
import { staffBookingApi } from "../../api/endpoints/booking";
import { hasTokenAuthority } from "../../api/session";
import type {
  AvailableMechanicResponse,
  EstimateResponse,
  EstimateStatus,
  EstimateSummaryResponse,
  EstimateType,
  PartResponse,
  SymptomSuggestedServiceResponse,
  ServiceResponse,
  ServiceQuoteResponse,
  ServiceVehiclePricingResponse,
  StaffResponse,
  WorkOrderPartLineResponse,
  WorkOrderPartStatus,
  WorkOrderResponse,
  WorkOrderServiceStatus,
  WorkOrderStatus,
} from "../../api/types";

// ── Nhãn & màu ────────────────────────────────────────────────────────────────

export const WO_STATUS_LABEL: Record<WorkOrderStatus, string> = {
  CREATED: "Mới tạo",
  DIAGNOSING: "Đang chẩn đoán",
  PENDING_APPROVAL: "Chờ duyệt",
  IN_PROGRESS: "Đang sửa",
  // COMPLETED không còn được ghi (xem `WorkOrderCompletionTransaction`): phiếu
  // đi thẳng IN_PROGRESS → PENDING_PAYMENT. Dữ liệu cũ ở COMPLETED mang cùng
  // nghĩa "sửa xong, chờ thu tiền" nên dùng chung nhãn, tránh hiện hai trạng
  // thái khác tên cho cùng một mốc nghiệp vụ.
  COMPLETED: "Chờ thanh toán",
  PENDING_PAYMENT: "Chờ thanh toán",
  // CLOSED = đã thanh toán xong - trạng thái "hoàn thành" thực sự của phiếu.
  CLOSED: "Hoàn thành",
  CANCELED: "Đã huỷ",
};

export const WO_STATUS_TONE: Record<
  WorkOrderStatus,
  "default" | "primary" | "warning" | "accent"
> = {
  CREATED: "default",
  DIAGNOSING: "primary",
  PENDING_APPROVAL: "warning",
  IN_PROGRESS: "primary",
  COMPLETED: "warning",
  PENDING_PAYMENT: "warning",
  CLOSED: "accent",
  CANCELED: "default",
};

const ESTIMATE_STATUS_LABEL: Record<EstimateStatus, string> = {
  DRAFT: "Nháp",
  PENDING_APPROVAL: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  PARTIALLY_APPROVED: "Duyệt một phần",
  REJECTED: "Bị từ chối",
};

const ESTIMATE_TYPE_LABEL: Record<EstimateType, string> = {
  INITIAL: "Báo giá ban đầu",
  SUPPLEMENTARY: "Báo giá bổ sung",
};

const SERVICE_LINE_STATUS_LABEL: Record<WorkOrderServiceStatus, string> = {
  PENDING: "Chờ duyệt",
  APPROVED: "Đã duyệt",
  REJECTED: "Bị từ chối",
  IN_PROGRESS: "Đang làm",
  COMPLETED: "Hoàn thành",
};

/**
 * Nhãn tiếng Việt cho tầng giá mà inventory-service đã chọn.
 *
 * <p>Backend trả `EXACT | BRAND | BASE` - đúng về kỹ thuật nhưng nhân viên
 * xưởng không đọc được ngay. Hiển thị nguyên chuỗi này ở đây là chỗ duy nhất
 * người dùng cần hiểu "vì sao giá lại là số này".
 */
const PRICING_SOURCE_LABEL: Record<string, string> = {
  EXACT: "Giá riêng của xe này",
  BRAND: "Giá chung theo hãng xe",
  BASE: "Giá mặc định của dịch vụ",
};

const BOM_SOURCE_LABEL: Record<string, string> = {
  EXACT: "định mức riêng của xe này",
  BRAND: "định mức chung theo hãng",
  DEFAULT: "định mức mặc định",
};

/**
 * Giới hạn số lượng xuất/trả theo đúng công thức của backend.
 *
 * Backend (`WorkOrderPartTransaction.remainingReserved`) tính:
 *   remaining = reserved - issued - released
 * và trả lỗi 400 nếu `quantity` vượt quá `remaining`. Frontend phải clamp
 * theo đúng công thức này, nếu không người dùng sẽ thấy lỗi khó hiểu.
 */
function clampQty(
  line: WorkOrderPartLineResponse,
  requested: number | undefined,
): number {
  const remaining = Math.max(
    0,
    line.reservedQuantity - line.issuedQuantity - line.releasedQuantity,
  );
  const qty = Math.max(1, Math.floor(requested ?? 1));
  return Math.min(qty, Math.max(1, remaining));
}

const PART_STATUS_LABEL: Record<WorkOrderPartStatus, string> = {
  PENDING: "Chờ duyệt",  APPROVED: "Đã duyệt",
  REJECTED: "Bị từ chối",
  PARTIALLY_RESERVED: "Đã giữ một phần",
  RESERVED: "Đã giữ kho",
  FAILED: "Giữ kho thất bại",
  ISSUED: "Đã xuất",
  RETURNED: "Đã trả lại",
};

function fmtMoney(n: number | null | undefined): string {
  if (n == null) return "-";
  return `${n.toLocaleString("vi-VN")}đ`;
}

function fmtTime(iso?: string | null) {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

// ── Props ────────────────────────────────────────────────────────────────────

interface Props {
  workOrderId: string;
  onClose: () => void;
  /** Được gọi sau mỗi thay đổi trạng thái phiếu để list bên ngoài reload. */
  onChanged?: () => void;
}

export default function AdminWorkOrderDetail({
  workOrderId,
  onClose,
  onChanged,
}: Props) {
  const t = useToast();

  const [order, setOrder] = useState<WorkOrderResponse | null>(null);
  const [estimates, setEstimates] = useState<EstimateSummaryResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showCreateEstimate, setShowCreateEstimate] = useState(false);
  const [newEstimateNote, setNewEstimateNote] = useState("");
  // Giữ bản đang nhập khi tải lại phiếu sau khi thêm/gỡ hạng mục hoặc đổi tab báo giá.
  const [estimateNoteDrafts, setEstimateNoteDrafts] = useState<Record<string, string>>({});

  /** Estimate đang mở chi tiết. */
  const [activeEstimateId, setActiveEstimateId] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<EstimateResponse | null>(null);
  const [estimateLoading, setEstimateLoading] = useState(false);

  // Quyền - lấy từ claim `authorities` của access token.
  const can = useCallback(
    (authority: string) => hasTokenAuthority(authority),
    [],
  );

  /** Tên nhân viên theo id - để hiển thị tên thay vì uuid rút gọn. */
  const [staffNames, setStaffNames] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detail, list, staffList] = await Promise.all([
        workOrderApi.getWorkOrder(workOrderId),
        estimateApi.listByWorkOrder(workOrderId).catch(() => []),
        staffApi.listStaff({ size: 200 }).catch(() => ({ items: [] })),
      ]);
      setOrder(detail);
      setEstimates(list);
      const names: Record<string, string> = {};
      for (const s of staffList.items ?? []) {
        names[s.id] = [s.fullName, s.employeeCode].filter(Boolean).join(" · ") || s.id;
      }
      setStaffNames(names);
      return detail;
    } catch (err) {
      setOrder(null);
      setError(
        err instanceof Error
          ? err.message
          : "Không tải được chi tiết phiếu sửa chữa",
      );
      return null;
    } finally {
      setLoading(false);
    }
  }, [workOrderId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Sắp xếp báo giá: báo giá BỔ SUNG nằm trước báo giá ban đầu.
  //
  // Lý do: báo giá bổ sung là việc đang diễn ra (khách vừa duyệt thêm hạng
  // mục), còn báo giá ban đầu đã xong. Tư vấn viên khi mở phiếu cần thấy
  // báo giá mới nhất trước tiên, không phải báo giá cũ.
  //
  // Backend (`EstimateTransaction.list`) cũng đã sắp xếp sẵn theo đúng quy
  // tắc này; đoạn dưới chỉ là lớp bảo vệ để UI không phụ thuộc thứ tự do
  // server trả về. Trong cùng nhóm (cùng loại) thì báo giá mới hơn đứng trước.
  const sortedEstimates = useMemo(() => {
    const typeRank = (type: string) => (type === "SUPPLEMENTARY" ? 0 : 1);
    return [...estimates].sort((a, b) => {
      const diff = typeRank(a.type) - typeRank(b.type);
      if (diff !== 0) return diff;
      const timeDiff =
        new Date(b.createdAt ?? 0).getTime() -
        new Date(a.createdAt ?? 0).getTime();
      return timeDiff !== 0 ? timeDiff : b.id.localeCompare(a.id);
    });
  }, [estimates]);

  // Mở estimate đầu tiên (nếu có) để người dùng không phải bấm thêm.
  useEffect(() => {
    if (!activeEstimateId && sortedEstimates.length > 0) {
      setActiveEstimateId(sortedEstimates[0].id);
    }
    if (
      activeEstimateId &&
      !sortedEstimates.some((e) => e.id === activeEstimateId)
    ) {
      setActiveEstimateId(sortedEstimates[0]?.id ?? null);
    }
  }, [sortedEstimates, activeEstimateId]);

  const loadEstimate = useCallback(async (estimateId: string) => {
    setEstimateLoading(true);
    try {
      const data = await estimateApi.getEstimate(estimateId);
      setEstimate(data);
      return data;
    } catch (err) {
      t.error(
        err instanceof Error ? err.message : "Không tải được chi tiết báo giá",
      );
      return null;
    } finally {
      setEstimateLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (activeEstimateId) void loadEstimate(activeEstimateId);
    else setEstimate(null);
  }, [activeEstimateId, loadEstimate]);

  // Sau khi duyệt báo giá, backend xử lý giữ kho bất đồng bộ qua Kafka
  // (PartsReservationRequestedEvent → PartsReservedEvent). Ngay sau khi bấm
  // "Lưu quyết định", phần tử vẫn hiển thị "Đã duyệt", nên cần vài lần thử
  // lại theo lịch để bắt được trạng thái RESERVED và phiếu IN_PROGRESS.
  const [polling, setPolling] = useState(false);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopPolling = useCallback(() => {
    setPolling(false);
    if (pollTimer.current) {
      clearTimeout(pollTimer.current);
      pollTimer.current = null;
    }
  }, []);

  /**
   * Bắt đầu polling trong `durationMs`, dừng sớm nếu `until()` trả về true.
   *
   * `until` nhận dữ liệu vừa tải về nên điều kiện dừng luôn phản ánh trạng
   * thái thật của backend, không phụ thuộc vào state React (state có thể đã
   * cũ lúc callback chạy).
   */
  const startPolling = useCallback(
    (durationMs: number, until?: (o: WorkOrderResponse, e: EstimateResponse | null) => boolean) => {
      setPolling(true);
      const startedAt = Date.now();
      const tick = async () => {
        const [o, e] = await Promise.all([
          load(),
          activeEstimateId ? loadEstimate(activeEstimateId) : Promise.resolve(null),
        ]);
        if (
          (until && o && until(o, e)) ||
          Date.now() - startedAt > durationMs
        ) {
          stopPolling();
          return;
        }
        pollTimer.current = setTimeout(tick, 2000);
      };
      pollTimer.current = setTimeout(tick, 1500);
    },
    [load, loadEstimate, activeEstimateId, stopPolling],
  );

  useEffect(() => () => stopPolling(), [stopPolling]);

  /** Gọi hành động phiếu rồi reload cả phiếu lẫn estimate đang mở. */
  /**
   * Thêm các dịch vụ khách đã chọn khi đặt lịch vào báo giá vừa tạo.
   *
   * <p>Không rollback khi một dịch vụ lỗi: báo giá đã tạo và những dịch vụ thêm
   * được vẫn có giá trị. Lỗi thường gặp là giá theo xe chưa cấu hình hoặc dịch
   * vụ đã ngừng cung cấp - tư vấn viên thêm tay được.
   *
   * @return số dịch vụ thêm được và số dịch vụ lỗi.
   */
  const prefillBookingServices = useCallback(
    async (
      estimateId: string,
      bookingId: string | null,
    ): Promise<{ added: number; failed: number }> => {
      if (!bookingId) return { added: 0, failed: 0 };
      let services: { serviceId: string }[] = [];
      try {
        const booking = await staffBookingApi.getBooking(bookingId);
        services = booking.services ?? [];
      } catch {
        return { added: 0, failed: 0 };
      }
      let added = 0;
      let failed = 0;
      for (const service of services) {
        try {
          // autoExpandBom: kèm luôn phụ tùng định mức của dịch vụ.
          await estimateApi.addService(estimateId, {
            serviceId: service.serviceId,
            autoExpandBom: true,
          });
          added += 1;
        } catch {
          failed += 1;
        }
      }
      return { added, failed };
    },
    [],
  );

  const runAction = useCallback(
    async (fn: () => Promise<unknown>, successMessage: string) => {
      setBusy(true);
      try {
        await fn();
        t.success(successMessage);
        await load();
        if (activeEstimateId) await loadEstimate(activeEstimateId);
        onChanged?.();
      } catch (err) {
        t.error(
          err instanceof Error ? err.message : "Thao tác không thành công",
        );
      } finally {
        setBusy(false);
      }
    },
    [t, load, loadEstimate, activeEstimateId, onChanged],
  );

  const navigate = useNavigate();

  /** Mở phiếu hóa đơn của phiếu sửa chữa (API idempotent: đã có thì trả lại). */
  const openInvoice = useCallback(async () => {
    if (!order) return;
    setBusy(true);
    try {
      const invoice = await billingApi.createFromWorkOrder(order.id);
      onClose();
      navigate(`/admin/invoices?invoice=${invoice.id}`);
    } catch (err) {
      t.error(
        err instanceof Error ? err.message : "Không mở được phiếu hóa đơn",
      );
    } finally {
      setBusy(false);
    }
  }, [order, navigate, onClose, t]);

  if (loading) {
    return (
      <ModalShell title="Đang tải..." onClose={onClose}>
        <div className="py-10 text-center text-sm text-ink-muted">
          Đang tải chi tiết phiếu sửa chữa...
        </div>
      </ModalShell>
    );
  }

  if (error || !order) {
    return (
      <ModalShell title="Không tải được phiếu" onClose={onClose}>
        <div className="py-10 text-center">
          <p className="text-sm text-ink-muted mb-4">{error}</p>
          <Button variant="outline" onClick={() => void load()}>
            <IconRefresh size={14} /> Thử lại
          </Button>
        </div>
      </ModalShell>
    );
  }

  const canStartDiagnosis =
    order.status === "CREATED" && can("WORK_ORDER_DIAGNOSIS_START");
  const canComplete =
    order.status === "IN_PROGRESS" && can("WORK_ORDER_COMPLETE");
  // Tư vấn viên hoàn thành hộ thợ: đóng nốt các hạng mục chưa được thợ bấm
  // "Hoàn thành" rồi chuyển phiếu sang chờ thanh toán.
  const canCompleteForce =
    order.status === "IN_PROGRESS" && can("WORK_ORDER_COMPLETE_FORCE");
  // Hai nút "Hoàn thành" và "Hoàn thành thay thợ" được gộp làm một: người dùng
  // chỉ cần biết "chốt phiếu". Việc phải đóng nốt hạng mục thay thợ hay không
  // là chi tiết kỹ thuật, và quyền đã quyết định ai được làm - nếu còn hạng mục
  // dở dang mà không có quyền force thì backend sẽ báo lỗi rõ ràng.
  const hasOutstandingLines = Boolean(
    estimate &&
      [
        ...estimate.serviceLines.filter((l) => l.status !== "COMPLETED" && l.status !== "REJECTED"),
        ...estimate.partLines.filter((l) => l.status === "PENDING" || l.status === "APPROVED"),
      ].length > 0,
  );
  const canShowComplete = canComplete || canCompleteForce;
  // Phụ tùng còn giữ chỗ nhưng chưa xuất: complete() sẽ tự nhả phần này, nghĩa
  // là không trừ kho và không vào hóa đơn. Đó thường là bấm sót chứ không phải
  // chủ ý, nên phải cảnh báo trước khi chốt.
  const outstandingParts = estimate
    ? estimate.partLines.filter(
        (l) =>
          l.reservedQuantity - l.issuedQuantity - l.releasedQuantity > 0,
      )
    : [];
  const canCancel =
    ["CREATED", "DIAGNOSING", "PENDING_APPROVAL"].includes(order.status) &&
    can("WORK_ORDER_CANCEL");
  // Xoá phiếu chỉ khi phiếu chưa bắt đầu sửa xe (khớp với quy tắc backend).
  const canDelete =
    ["CREATED", "DIAGNOSING", "PENDING_APPROVAL"].includes(order.status) &&
    can("WORK_ORDER_DELETE");
  const canCreateEstimate =
    ["DIAGNOSING", "IN_PROGRESS"].includes(order.status) &&
    can("ESTIMATE_CREATE");
  // Hóa đơn chỉ tạo được khi phiếu đã hoàn thành sửa chữa và chờ thanh toán.
  const canCreateInvoice =
    order.status === "PENDING_PAYMENT" && can("INVOICE_WRITE");

  return (
    <ModalShell
      title={order.code}
      subtitle={`Phiếu sửa chữa · ${WO_STATUS_LABEL[order.status]}`}
      onClose={onClose}
      wide
    >
      <div className="space-y-5">
        {/* ── Tổng quan ── */}
        <div className="grid sm:grid-cols-4 gap-3 text-sm">
          <InfoBox label="Trạng thái">
            <Badge tone={WO_STATUS_TONE[order.status]}>
              {WO_STATUS_LABEL[order.status]}
            </Badge>
          </InfoBox>
          <InfoBox label="Khách hàng">
            <div className="font-semibold text-xs">
              {order.customer?.fullName ?? "-"}
            </div>
            <div className="text-[11px] text-ink-muted">
              {order.customer?.phone ?? ""}
            </div>
          </InfoBox>
          <InfoBox label="Phương tiện">
            <div className="font-semibold text-xs">
              {order.vehicle
                ? `${order.vehicle.make ?? ""} ${order.vehicle.model ?? ""}`.trim() ||
                  "-"
                : "-"}
            </div>
            <div className="text-[11px] text-ink-muted font-mono">
              {order.vehicle?.licensePlate ?? ""}
            </div>
          </InfoBox>
          <InfoBox label="ODO vào">
            <div className="font-semibold text-xs">
              {order.odometerIn != null
                ? `${order.odometerIn.toLocaleString("vi-VN")} km`
                : "-"}
            </div>
            {order.odometerOut != null && (
              <div className="text-[11px] text-ink-muted">
                ra: {order.odometerOut.toLocaleString("vi-VN")} km
              </div>
            )}
          </InfoBox>
        </div>

        {(order.customerNote ||
          order.vehicleCondition ||
          order.damageImageUrl ||
          order.booking?.damageImageUrl ||
          order.vehicleBrandSnapshot ||
          order.vehicleModelSnapshot) && (
          <div className="bg-bgsoft/60 rounded-lg p-3 text-sm text-ink-light space-y-2">
            {(order.vehicleBrandSnapshot || order.vehicleModelSnapshot) && (
              <div>
                <span className="font-medium text-ink">
                  Dòng xe từ lịch hẹn:{" "}
                </span>
                <span className="font-semibold text-primary">
                  {[order.vehicleBrandSnapshot, order.vehicleModelSnapshot]
                    .filter(Boolean)
                    .join(" ")}
                </span>
              </div>
            )}
            {order.customerNote && (
              <div>
                <span className="font-medium text-ink">Ghi chú khách: </span>
                {order.customerNote}
              </div>
            )}
            {order.vehicleCondition && (
              <div className="whitespace-pre-line">
                <span className="font-medium text-ink">
                  Tình trạng xe / Triệu chứng AI:{" "}
                </span>
                {order.vehicleCondition}
              </div>
            )}
            {(() => {
              const damageImages = parseDamageImageUrls(
                order.damageImageUrl || order.booking?.damageImageUrl,
              );
              if (damageImages.length === 0) return null;
              return (
                <div className="pt-1">
                  <div className="font-medium text-ink mb-1.5">
                    Ảnh hư hỏng khách gửi (AI · {damageImages.length} ảnh):
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    {damageImages.map((imgUrl, idx) => (
                      <a
                        key={`${imgUrl}-${idx}`}
                        href={imgUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="relative inline-block rounded-xl overflow-hidden border border-ink/15 hover:opacity-90 transition-opacity bg-white"
                        title={`Bấm để mở ảnh #${idx + 1} kích thước đầy đủ`}
                      >
                        <img
                          src={imgUrl}
                          alt={`Ảnh hư hỏng xe #${idx + 1}`}
                          className="max-h-52 w-auto object-contain bg-white"
                        />
                        {damageImages.length > 1 && (
                          <span className="absolute bottom-1 left-1 bg-black/75 text-white text-[10px] font-mono px-1.5 py-0.5 rounded">
                            Ảnh #{idx + 1}
                          </span>
                        )}
                      </a>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* ── Thao tác vòng đời ── */}
        <div className="flex gap-2 flex-wrap">
          {canStartDiagnosis && (
            <Button
              size="sm"
              disabled={busy}
              onClick={() =>
                void (async () => {
                  setBusy(true);
                  try {
                    await workOrderApi.startDiagnosis(order.id);
                    // Vào chẩn đoán nghĩa là đã có việc để làm - tạo luôn báo
                    // giá ban đầu để tư vấn viên không phải bấm thêm một lần.
                    const created = await estimateApi.createEstimate(order.id, {
                      type: "INITIAL",
                    });
                    // Điền sẵn các dịch vụ khách đã chọn khi đặt lịch: đó là
                    // lý do xe vào xưởng. Khách vẫn có thể thêm dịch vụ khác.
                    const prefill = await prefillBookingServices(
                      created.id,
                      order.bookingId,
                    );
                    t.success(
                      prefill.failed === 0
                        ? `Đã tạo báo giá ban đầu${prefill.added > 0 ? ` với ${prefill.added} dịch vụ khách đã đặt` : ""}`
                        : `Đã tạo báo giá ban đầu - ${prefill.added} dịch vụ được thêm, ${prefill.failed} dịch vụ không thêm được (giá theo xe hoặc ngừng cung cấp)`,
                    );
                    await load();
                    setActiveEstimateId(created.id);
                    await loadEstimate(created.id);
                    onChanged?.();
                  } catch (err) {
                    t.error(
                      err instanceof Error
                        ? err.message
                        : "Không bắt đầu chẩn đoán được",
                    );
                  } finally {
                    setBusy(false);
                  }
                })()
              }
            >
              <IconArrowRight size={14} /> Bắt đầu chẩn đoán
            </Button>
          )}
          {canShowComplete && (
            <Button
              size="sm"
              disabled={busy}
              onClick={() => {
                const force = hasOutstandingLines && canCompleteForce;
                const partsWarning =
                  outstandingParts.length > 0
                    ? "\n\nCẢNH BÁO: còn phụ tùng giữ chỗ chưa xuất kho (" +
                      outstandingParts
                        .map(
                          (l) =>
                            `${l.snapshotName ?? l.id} (${l.reservedQuantity - l.issuedQuantity - l.releasedQuantity})`,
                        )
                        .join(", ") +
                      "). Phần này sẽ được nhả về kho và KHÔNG vào hóa đơn."
                    : "";
                const message =
                  (force
                    ? "Chốt phiếu sửa chữa?\n\n" +
                      "Còn hạng mục chưa được kỹ thuật viên bấm 'Hoàn thành' - hệ thống sẽ đóng nốt thay thợ. " +
                      "Hạng mục khách chưa duyệt sẽ bị loại và KHÔNG tính tiền."
                    : "Chốt phiếu sửa chữa và chuyển sang chờ thanh toán?") +
                  partsWarning;
                if (!window.confirm(message)) return;
                void runAction(
                  () =>
                    force
                      ? workOrderApi.completeWorkOrderForce(order.id)
                      : workOrderApi.completeWorkOrder(order.id),
                  force
                    ? "Đã hoàn thành phiếu sửa chữa thay kỹ thuật viên"
                    : "Đã hoàn thành phiếu sửa chữa",
                );
              }}
              title={
                hasOutstandingLines && canCompleteForce
                  ? "Còn hạng mục dở dang - sẽ đóng nốt thay kỹ thuật viên"
                  : "Mọi hạng mục đã xong"
              }
            >
              <IconCheck size={14} /> Hoàn thành
            </Button>
          )}
          {canCancel && (
            <Button
              size="sm"
              variant="outline"
              className="text-red-600 border-red-200 hover:bg-red-50"
              disabled={busy}
              onClick={() => {
                if (
                  !window.confirm(
                    "Huỷ phiếu sửa chữa? Phụ tùng còn giữ trong kho sẽ được giải phóng.",
                  )
                )
                  return;
                void runAction(
                  () => workOrderApi.cancelWorkOrder(order.id),
                  "Đã huỷ phiếu sửa chữa",
                );
              }}
            >
              <IconClose size={14} /> Huỷ phiếu
            </Button>
          )}
          {canDelete && (
            <Button
              size="sm"
              variant="outline"
              className="text-red-600 border-red-200 hover:bg-red-50"
              disabled={busy}
              onClick={() => {
                if (
                  !window.confirm(
                    "Xoá phiếu sửa chữa này?\n\n" +
                      "Phiếu và toàn bộ báo giá, hạng mục sẽ bị xoá vĩnh viễn. " +
                      "Phụ tùng đang giữ chỗ trong kho sẽ được trả lại.",
                  )
                )
                  return;
                void runAction(
                  () => workOrderApi.deleteWorkOrder(order.id),
                  "Đã xoá phiếu sửa chữa",
                );
              }}
            >
              <IconTrash size={14} /> Xoá phiếu
            </Button>
          )}
          {canCreateEstimate && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => setShowCreateEstimate((value) => !value)}
            >
              <IconPlus size={14} />
              {order.status === "DIAGNOSING"
                ? "Tạo báo giá ban đầu"
                : "Tạo báo giá bổ sung"}
            </Button>
          )}
          {canCreateInvoice && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void openInvoice()}
            >
              <IconCash size={14} /> Phiếu hoá đơn
            </Button>
          )}
        </div>

        {canCreateEstimate && showCreateEstimate && (
          <form
            className="rounded-xl border border-ink/10 p-4 space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (busy) return;
              const type: EstimateType =
                order.status === "DIAGNOSING" ? "INITIAL" : "SUPPLEMENTARY";
              void (async () => {
                setBusy(true);
                try {
                  const created = await estimateApi.createEstimate(order.id, {
                    type,
                    note: newEstimateNote.trim() || null,
                  });
                  setShowCreateEstimate(false);
                  setNewEstimateNote("");
                  t.success(`Đã tạo ${ESTIMATE_TYPE_LABEL[type].toLowerCase()}`);
                  await load();
                  setActiveEstimateId(created.id);
                  await loadEstimate(created.id);
                  onChanged?.();
                } catch (err) {
                  t.error(err instanceof Error ? err.message : "Không tạo được báo giá");
                } finally {
                  setBusy(false);
                }
              })();
            }}
          >
            <label htmlFor="new-estimate-note" className="block text-sm font-semibold">
              Ghi chú cho khách hàng · Lý do đề xuất dịch vụ
            </label>
            <textarea
              id="new-estimate-note"
              rows={4}
              maxLength={5000}
              value={newEstimateNote}
              onChange={(event) => setNewEstimateNote(event.target.value)}
              disabled={busy}
              placeholder="Ví dụ: Má phanh trước đã mòn, cần thay để đảm bảo an toàn. Dầu động cơ đã đến hạn nên đề xuất thay dầu."
              className="w-full rounded-lg border border-ink/20 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <p className="text-xs text-ink-muted">
              Khách hàng sẽ đọc ghi chú này khi xem và duyệt báo giá. Không bắt buộc · {newEstimateNote.length}/5000 ký tự.
            </p>
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? "Đang tạo..." : "Tạo báo giá"}
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setShowCreateEstimate(false)}>
                Hủy
              </Button>
            </div>
          </form>
        )}

        {!can("WORK_ORDER_CREATE") && (
          <AuthorityHint message="Bạn không có quyền tạo phiếu sửa chữa (WORK_ORDER_CREATE)." />
        )}

        {/* ── Báo giá ── */}
        <section>
          <h4 className="text-xs font-bold text-ink-muted uppercase tracking-wider mb-2">
            Báo giá ({estimates.length})
          </h4>
          {estimates.length === 0 ? (
            <div className="text-sm text-ink-muted border border-ink/8 rounded-xl p-4">
              Chưa có báo giá nào.
            </div>
          ) : (
            <div className="flex gap-2 flex-wrap mb-3">
              {sortedEstimates.map((e) => (
                <button
                  key={e.id}
                  onClick={() => setActiveEstimateId(e.id)}
                  className={[
                    "text-left px-3 py-2 rounded-xl border transition-colors text-sm",
                    activeEstimateId === e.id
                      ? "border-primary bg-primary/5"
                      : "border-ink/10 hover:border-primary/40",
                  ].join(" ")}
                >
                  <div className="font-mono font-semibold text-xs">{e.code}</div>
                  <div className="text-[11px] text-ink-muted">
                    {ESTIMATE_TYPE_LABEL[e.type as EstimateType] ??
                      e.type}{" "}
                    · {ESTIMATE_STATUS_LABEL[e.status as EstimateStatus] ??
                      e.status}
                  </div>
                </button>
              ))}
            </div>
          )}

          {activeEstimateId && (
            <EstimatePanel
              estimate={estimate?.id === activeEstimateId ? estimate : null}
              loading={estimateLoading}
              noteDraft={estimateNoteDrafts[activeEstimateId]}
              onNoteChange={(value) => setEstimateNoteDrafts((current) => ({
                ...current,
                [activeEstimateId]: value,
              }))}
              workOrder={order}
              polling={polling}
              staffNames={staffNames}
              onChanged={async () => {
                await load();
                await loadEstimate(activeEstimateId);
                onChanged?.();
              }}
              onDecided={async () => {
                // Chờ Kafka giữ kho xong rồi polling để cập nhật trạng thái.
                // Dừng sớm khi mọi dòng phụ tùng đã sang RESERVED/FAILED và
                // phiếu đã rời PENDING_APPROVAL.
                startPolling(30000, (o, e) => {
                  if (!e) return false;
                  const parts = e.partLines ?? [];
                  const settled =
                    parts.length > 0 &&
                    parts.every((p) =>
                      ["RESERVED", "PARTIALLY_RESERVED", "FAILED", "ISSUED"].includes(
                        p.status,
                      ),
                    );
                  return settled && o.status !== "PENDING_APPROVAL";
                });
              }}
            />
          )}
        </section>

        {/* ── Lịch sử trạng thái ── */}
        {order.statusHistory.length > 0 && (
          <section>
            <h4 className="text-xs font-bold text-ink-muted uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <IconActivity size={13} /> Lịch sử trạng thái
            </h4>
            <div className="space-y-1.5">
              {order.statusHistory.map((h) => (
                <div
                  key={h.id}
                  className="text-xs flex items-center gap-2 flex-wrap"
                >
                  <span className="text-ink-muted inline-flex items-center gap-1">
                    <IconClock size={11} />
                    {fmtTime(h.createdAt)}
                  </span>
                  <span className="text-ink">
                    {h.statusFrom ?? "-"} → <strong>{h.statusTo}</strong>
                  </span>
                  {h.note && (
                    <span className="text-ink-muted">({h.note})</span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </ModalShell>
  );
}

// =========================
// Estimate panel
// =========================

function EstimatePanel({
  estimate,
  loading,
  noteDraft,
  onNoteChange,
  workOrder,
  polling,
  staffNames,
  onChanged,
  onDecided,
}: {
  estimate: EstimateResponse | null;
  loading: boolean;
  noteDraft: string | undefined;
  onNoteChange: (value: string) => void;
  workOrder: WorkOrderResponse;
  polling?: boolean;
  staffNames: Record<string, string>;
  onChanged: () => Promise<void>;
  onDecided?: () => Promise<void> | void;
}) {
  const t = useToast();
  const [busy, setBusy] = useState(false);
  const [showAddService, setShowAddService] = useState(false);
  const [showAddPart, setShowAddPart] = useState(false);
  const [showDecision, setShowDecision] = useState(false);

  const can = useCallback((a: string) => hasTokenAuthority(a), []);

  if (loading || !estimate) {
    return (
      <div className="border border-ink/8 rounded-xl p-6 text-center text-sm text-ink-muted">
        Đang tải báo giá...
      </div>
    );
  }

  const editable = estimate.status === "DRAFT";
  const note = noteDraft ?? estimate.note ?? "";
  const noteChanged = note.trim() !== (estimate.note ?? "");
  /**
   * Số tiền thực sự vào hóa đơn: dịch vụ đã hoàn thành + phụ tùng đã xuất kho.
   *
   * <p>Khớp với cách `WorkOrderCompletionTransaction` dựng `WorkOrderCompletedEvent`,
   * nên đây là con số khách sẽ thấy trên hóa đơn - khác với
   * `estimate.totalAmount` là tổng đã báo giá.
   */
  const actualCharge =
    estimate.serviceLines
      .filter((l) => l.status === "COMPLETED")
      .reduce((sum, l) => sum + l.totalPrice, 0) +
    estimate.partLines.reduce(
      (sum, l) => sum + (l.issuedQuantity > 0 ? l.totalPrice : 0),
      0,
    );
  // Tư vấn viên đánh dấu hoàn thành hạng mục thay kỹ thuật viên.
  const canCompleteLine = can("SERVICE_LINE_COMPLETE_FORCE");
  // Báo giá chỉ xoá được khi khách chưa quyết định (DRAFT / PENDING_APPROVAL).
  // Báo giá ban đầu đã dùng để sửa xe thì backend sẽ từ chối - nên ẩn nút
  // cho trường hợp đó để tránh bấm nhầm.
  const deletable =
    can("ESTIMATE_DELETE") &&
    (estimate.status === "DRAFT" || estimate.status === "PENDING_APPROVAL") &&
    (estimate.type === "SUPPLEMENTARY" ||
      !["IN_PROGRESS", "COMPLETED", "PENDING_PAYMENT", "CLOSED"].includes(
        workOrder.status,
      ));
  const pendingItems = [
    ...estimate.serviceLines
      .filter((l) => l.status === "PENDING")
      .map((l) => ({ type: "SERVICE" as const, id: l.id, label: l.snapshotName ?? l.id })),
    ...estimate.partLines
      .filter((l) => l.status === "PENDING")
      .map((l) => ({ type: "PART" as const, id: l.id, label: l.snapshotName ?? l.id })),
  ];

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      t.success(msg);
      await onChanged();
    } catch (err) {
      t.error(err instanceof Error ? err.message : "Thao tác không thành công");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border border-ink/8 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 bg-bgsoft/40 border-b border-ink/8 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <span className="font-mono font-bold text-sm">{estimate.code}</span>
          <span className="text-[11px] text-ink-muted ml-2">
            {ESTIMATE_TYPE_LABEL[estimate.type]} ·{" "}
            {ESTIMATE_STATUS_LABEL[estimate.status]}
          </span>
          {polling && (
            <span className="ml-2 text-[11px] text-primary inline-flex items-center gap-1">
              <IconRefresh size={11} className="animate-spin" />
              Đang chờ giữ kho...
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-[10px] text-ink-muted uppercase tracking-wider">
              Tổng báo giá
            </div>
            <div className="font-bold text-primary">
              {fmtMoney(estimate.totalAmount)}
            </div>
            {/* Tổng báo giá gồm mọi dòng khách đã duyệt, kể cả phụ tùng chưa
                xuất kho. Hóa đơn chỉ thu phần đã xuất, nên phải hiện riêng -
                nếu không người dùng tưởng bị tính tiền phần đã nhả. */}
            {actualCharge !== estimate.totalAmount && (
              <div className="text-[10px] text-ink-muted">
                Thực thu (đã xuất):{" "}
                <span className="font-semibold text-ink">
                  {fmtMoney(actualCharge)}
                </span>
              </div>
            )}
          </div>
          <Button variant="outline" size="sm" onClick={() => void onChanged()}>
            <IconRefresh size={13} />
          </Button>
          {deletable && (
            <Button
              variant="outline"
              size="sm"
              className="text-red-600 border-red-200 hover:bg-red-50"
              disabled={busy}
              onClick={() => {
                if (
                  !window.confirm(
                    `Xoá báo giá ${estimate.code}?\n\n` +
                      "Toàn bộ hạng mục dịch vụ và phụ tùng trong báo giá này sẽ bị xoá vĩnh viễn.",
                  )
                )
                  return;
                void act(
                  () => estimateApi.delete(estimate.id),
                  "Đã xoá báo giá",
                );
              }}
              title="Xoá báo giá"
            >
              <IconTrash size={13} />
            </Button>
          )}
        </div>
      </div>

      {/* Tổng tiền */}
      <div className="px-4 py-2 bg-bgsoft/20 border-b border-ink/8 flex gap-5 text-[11px] text-ink-muted">
        <span>
          Công: <strong className="text-ink">{fmtMoney(estimate.totalLaborAmount)}</strong>
        </span>
        <span>
          Phụ tùng:{" "}
          <strong className="text-ink">{fmtMoney(estimate.totalPartsAmount)}</strong>
        </span>
      </div>

      {/* Ghi chú giải thích cho khách, chỉ sửa khi báo giá còn nháp. */}
      <section className="p-4 border-b border-ink/8 space-y-2">
        <label htmlFor={`estimate-note-${estimate.id}`} className="block text-sm font-semibold">
          Ghi chú cho khách hàng · Lý do đề xuất dịch vụ
        </label>
        {editable && can("ESTIMATE_UPDATE") ? (
          <>
            <textarea
              id={`estimate-note-${estimate.id}`}
              rows={4}
              maxLength={5000}
              value={note}
              onChange={(event) => onNoteChange(event.target.value)}
              disabled={busy}
              placeholder="Giải thích tình trạng xe và lý do cần thực hiện từng dịch vụ trong báo giá..."
              className="w-full rounded-lg border border-ink/20 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-ink-muted">
                Hiển thị cho khách khi duyệt báo giá · {note.length}/5000 ký tự.
              </p>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || !noteChanged}
                onClick={() => void act(
                  () => estimateApi.updateNote(estimate.id, note.trim() || null),
                  "Đã lưu ghi chú báo giá",
                )}
              >
                Lưu ghi chú
              </Button>
            </div>
          </>
        ) : (
          <p className="text-sm text-ink-light whitespace-pre-wrap break-words">
            {estimate.note || "Chưa có ghi chú."}
          </p>
        )}
      </section>

      {/* Service lines */}
      <div className="p-3">
        <div className="flex items-center justify-between mb-2">
          <h5 className="text-xs font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
            <IconWrench size={12} /> Dịch vụ ({estimate.serviceLines.length})
          </h5>
          {editable && can("ESTIMATE_UPDATE") && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowAddService((v) => !v)}
            >
              <IconPlus size={13} /> Thêm dịch vụ
            </Button>
          )}
        </div>

        {showAddService && (
          <AddServiceToEstimate
            estimateId={estimate.id}
            workOrder={workOrder}
            onClose={() => setShowAddService(false)}
            onAdded={async () => {
              setShowAddService(false);
              await onChanged();
            }}
          />
        )}

        {estimate.serviceLines.length === 0 ? (
          <p className="text-xs text-ink-muted">Chưa có dịch vụ nào.</p>
        ) : (
          <div className="divide-y divide-ink/5 border border-ink/8 rounded-lg">
            {estimate.serviceLines.map((line) => (
              <div
                key={line.id}
                className="px-3 py-2 flex items-center justify-between gap-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="font-medium text-sm truncate">
                    {line.snapshotName ?? "-"}
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    {line.durationMinutes ?? 0} phút ·{" "}
                    {line.requiredTechs ?? 1} kỹ thuật viên
                    {line.assignedTechId && (
                      <span className="ml-1 font-medium text-primary">
                        · đã gán {staffNames[line.assignedTechId] ?? "kỹ thuật viên"}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge
                    tone={
                      line.status === "COMPLETED"
                        ? "accent"
                        : line.status === "APPROVED"
                          ? "primary"
                          : line.status === "REJECTED"
                            ? "default"
                            : "warning"
                    }
                  >
                    {SERVICE_LINE_STATUS_LABEL[line.status]}
                  </Badge>
                  <span className="font-semibold text-xs">
                    {fmtMoney(line.totalPrice)}
                  </span>
                  {canCompleteLine &&
                    workOrder.status === "IN_PROGRESS" &&
                    (line.status === "APPROVED" ||
                      line.status === "IN_PROGRESS") && (
                      <button
                        onClick={() =>
                          void act(
                            () =>
                              workOrderServiceLineApi.completeForce(line.id),
                            "Đã hoàn thành hạng mục thay kỹ thuật viên",
                          )
                        }
                        className="p-1 rounded-md hover:bg-green-50 text-ink-muted hover:text-green-600"
                        title="Hoàn thành hạng mục thay kỹ thuật viên"
                      >
                        <IconCheck size={13} />
                      </button>
                    )}
                  {editable && can("ESTIMATE_UPDATE") && (
                    <button
                      onClick={() =>
                        void act(
                          () =>
                            estimateApi.removeService(estimate.id, line.id),
                          "Đã gỡ dịch vụ khỏi báo giá",
                        )
                      }
                      className="p-1 rounded-md hover:bg-red-50 text-ink-muted hover:text-red-500"
                      title="Gỡ dịch vụ"
                    >
                      <IconTrash size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Part lines */}
      <div className="p-3 border-t border-ink/8">
        <div className="flex items-center justify-between mb-2">
          <h5 className="text-xs font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
            <IconPackage size={12} /> Phụ tùng ({estimate.partLines.length})
          </h5>
          {editable && can("ESTIMATE_UPDATE") && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowAddPart((v) => !v)}
            >
              <IconPlus size={13} /> Thêm phụ tùng
            </Button>
          )}
        </div>

        {showAddPart && (
          <AddPartToEstimate
            estimateId={estimate.id}
            onClose={() => setShowAddPart(false)}
            onAdded={async () => {
              setShowAddPart(false);
              await onChanged();
            }}
          />
        )}

        {estimate.partLines.length === 0 ? (
          <p className="text-xs text-ink-muted">Chưa có phụ tùng nào.</p>
        ) : (
          <div className="divide-y divide-ink/5 border border-ink/8 rounded-lg">
            {estimate.partLines.map((line) => (
              <div
                key={line.id}
                className="px-3 py-2 flex items-center justify-between gap-3 text-sm"
              >
                <div className="min-w-0">
                  <div className="font-medium text-sm truncate">
                    {line.snapshotName ?? "-"}
                  </div>
                  <div className="text-[11px] text-ink-muted font-mono">
                    {line.snapshotSku ?? "-"} · yêu cầu {line.requestedQuantity}{" "}
                    {line.snapshotUnit ?? ""} · giữ {line.reservedQuantity} · xuất{" "}
                    {line.issuedQuantity}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge
                    tone={
                      line.status === "ISSUED"
                        ? "accent"
                        : line.status === "APPROVED" ||
                            line.status === "RESERVED"
                          ? "primary"
                          : line.status === "REJECTED" ||
                              line.status === "FAILED"
                            ? "default"
                            : "warning"
                    }
                  >
                    {PART_STATUS_LABEL[line.status]}
                  </Badge>
                  <span className="font-semibold text-xs">
                    {fmtMoney(line.totalPrice)}
                  </span>
                  {editable && can("ESTIMATE_UPDATE") && (
                    <button
                      onClick={() =>
                        void act(
                          () => estimateApi.removePart(estimate.id, line.id),
                          "Đã gỡ phụ tùng khỏi báo giá",
                        )
                      }
                      className="p-1 rounded-md hover:bg-red-50 text-ink-muted hover:text-red-500"
                      title="Gỡ phụ tùng"
                    >
                      <IconTrash size={13} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Thao tác estimate */}
      <div className="px-3 py-3 border-t border-ink/8 bg-bgsoft/20 flex gap-2 flex-wrap">
        {estimate.status === "DRAFT" && can("ESTIMATE_SUBMIT") && (
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              void act(
                async () => {
                  // Không làm mất phần ghi chú vừa nhập nếu bấm gửi duyệt ngay.
                  if (noteChanged && can("ESTIMATE_UPDATE")) {
                    await estimateApi.updateNote(estimate.id, note.trim() || null);
                  }
                  return estimateApi.submit(estimate.id);
                },
                "Đã gửi báo giá để khách duyệt",
              )
            }
          >
            <IconArrowRight size={14} /> Gửi duyệt
          </Button>
        )}
        {estimate.status === "PENDING_APPROVAL" &&
          can("ESTIMATE_DECISION_RECORD") && (
            <Button
              size="sm"
              disabled={busy || pendingItems.length === 0}
              onClick={() => setShowDecision((v) => !v)}
            >
              <IconCheck size={14} /> Ghi nhận quyết định
            </Button>
          )}
        {showDecision && (
          <DecisionForm
            estimate={estimate}
            pendingItems={pendingItems}
            onCancel={() => setShowDecision(false)}
            onSubmit={async (items) => {
              setShowDecision(false);
              await act(
                () => estimateApi.decide(estimate.id, { items }),
                "Đã ghi nhận quyết định của khách",
              );
              // Giữ kho phụ tùng xử lý bất đồng bộ qua Kafka.
              await onDecided?.();
            }}
          />
        )}
      </div>

      {/* Phân công & xuất kho - chỉ khi Work Order IN_PROGRESS */}
      {workOrder.status === "IN_PROGRESS" && (
        <ServiceLineOps
          estimate={estimate}
          workOrderId={workOrder.id}
          onChanged={onChanged}
        />
      )}
    </div>
  );
}

// =========================
// Thêm dịch vụ / phụ tùng
// =========================

function AddServiceToEstimate({
  estimateId,
  workOrder,
  onClose,
  onAdded,
}: {
  estimateId: string;
  workOrder: WorkOrderResponse;
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const t = useToast();
  /** Chỉ người có quyền sửa catalog mới thấy khối "Lưu giá vào dịch vụ". */
  const can = useCallback((a: string) => hasTokenAuthority(a), []);
  const [services, setServices] = useState<ServiceResponse[]>([]);
  const [symptomSuggestions, setSymptomSuggestions] = useState<
    SymptomSuggestedServiceResponse[]
  >([]);
  const [keyword, setKeyword] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<ServiceResponse | null>(null);
  const [quote, setQuote] = useState<ServiceQuoteResponse | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [autoExpandBom, setAutoExpandBom] = useState(true);
  /**
   * Đơn giá áp dụng cho phiếu này. Rỗng = dùng giá catalog.
   *
   * <p>Cần khi dịch vụ chỉ có giá chung, chưa có giá riêng theo xe: tư vấn viên
   * chốt giá với khách ngay trong phiếu. Giá được lưu vào dòng dịch vụ nên hóa
   * đơn và báo cáo sau này vẫn đúng, mà catalog không bị thay đổi.
   */
  const [customPrice, setCustomPrice] = useState("");
  const reqId = useRef(0);

  // ── Lưu giá vào bảng giá dịch vụ (catalog) ngay tại phiếu ────────────────
  //
  // Trước đây tư vấn viên phải rời phiếu sang "Dịch vụ → Giá theo xe", lưu,
  // rồi quay lại chọn lại dịch vụ - mất 2-3 bước và mất toàn bộ ngữ cảnh
  // phiếu (đây là modal, đổi route là unmount). Nay lưu được tại chỗ:
  //
  //   GET  /api/services/{id}/pricings  → biết xe này đã có giá riêng chưa
  //   PUT  /api/services/{id}/pricings  → upsert theo (serviceId, brand, model)
  //
  // Lưu xong phải gọi lại quote vì giá + thời lượng + BOM đều đổi theo tầng
  // giá mới, và form "Thêm vào báo giá" phải hiển thị đúng số vừa lưu.
  /** Box cấu hình giá catalog chỉ mở khi người dùng bấm link gợi ý. */
  const [showPricingBox, setShowPricingBox] = useState(false);
  const [showCustomPrice, setShowCustomPrice] = useState(false);
  const [pricings, setPricings] = useState<ServiceVehiclePricingResponse[]>([]);
  const [pricingScope, setPricingScope] = useState<
    "EXACT" | "BRAND" | "BASE"
  >("EXACT");
  const [pricingPrice, setPricingPrice] = useState("");
  const [pricingDuration, setPricingDuration] = useState("");
  const [pricingBusy, setPricingBusy] = useState(false);
  const pricingReqId = useRef(0);

  useEffect(() => {
    let cancelled = false;
    inventoryApi
      .listServices({ keyword: keyword || undefined, isActive: true, size: 30 })
      .then((page) => { if (!cancelled) setServices((page.items ?? []).filter((s) => s.isActive)); })
      .catch(() => { if (!cancelled) setServices([]); });
    return () => { cancelled = true; };
  }, [keyword]);

  const brand =
    workOrder.vehicle?.make ??
    workOrder.vehicleBrandSnapshot ??
    workOrder.booking?.vehicleBrandSnapshot ??
    null;
  const model =
    workOrder.vehicle?.model ??
    workOrder.vehicleModelSnapshot ??
    workOrder.booking?.vehicleModelSnapshot ??
    null;

  // Tự động gợi ý dịch vụ tham khảo dựa trên triệu chứng/tình trạng xe (tư vấn viên có thể bỏ qua)
  const symptomHint = (
    workOrder.vehicleCondition ??
    workOrder.booking?.symptomSummary ??
    ""
  ).trim();
  useEffect(() => {
    if (!symptomHint) {
      setSymptomSuggestions([]);
      return;
    }
    let cancelled = false;
    inventoryApi
      .suggestServicesBySymptoms({
        keyword: symptomHint,
        brand,
        model,
      })
      .then((res) => {
        if (!cancelled) setSymptomSuggestions(res ?? []);
      })
      .catch(() => {
        if (!cancelled) setSymptomSuggestions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [symptomHint, brand, model]);
  /**
   * Chuẩn hoá khoá xe giống backend (`VehicleKeyNormalizer.normalize`):
   * trim → uppercase, rỗng/null → `ALL`.
   *
   * <p>Phải khớp chính xác thì mới tìm được dòng cấu hình giá đang áp cho xe -
   * backend lưu key đã chuẩn hoá, còn `vehicle.make/model` là chuỗi thô người
   * dùng nhập ("Toyota", "Vios").
   */
  const normalizeKey = (value?: string | null) => {
    const trimmed = (value ?? "").trim();
    return trimmed === "" ? "ALL" : trimmed.toUpperCase();
  };
  const brandKey = normalizeKey(brand);
  const modelKey = normalizeKey(model);
  const hasVehicleKey = brandKey !== "ALL";

  useEffect(() => {
    reqId.current++;
    pricingReqId.current++;
    setSelected(null); setQuote(null); setQuoteError(null); setQuoteLoading(false);
    setCustomPrice("");
    setShowPricingBox(false); setShowCustomPrice(false);
    setPricings([]);
    setPricingPrice("");
    setPricingDuration("");
    // Phiếu thiếu hãng xe thì chỉ còn "giá mặc định" là phạm vi lưu được.
    setPricingScope(hasVehicleKey ? "EXACT" : "BASE");
    return () => { reqId.current++; pricingReqId.current++; };
  }, [brand, model, estimateId, hasVehicleKey]);

  const loadQuote = useCallback((service: ServiceResponse) => {
    const id = ++reqId.current;
    setSelected(service);
    setQuote(null);
    setQuoteError(null);
    setQuoteLoading(true);
    inventoryApi
      .getServiceQuote(service.id, { brand, model })
      .then((q) => {
        if (reqId.current !== id) return;
        setQuote(q);
      })
      .catch((err) => {
        if (reqId.current !== id) return;
        setQuoteError(err instanceof Error ? err.message : "Không tải được báo giá");
      })
      .finally(() => {
        if (reqId.current === id) setQuoteLoading(false);
      });
  }, [brand, model]);

  /**
   * Nạp các cấu hình giá theo xe của dịch vụ đang chọn.
   *
   * <p>Không có endpoint "đọc 1 cấu hình theo brand+model" nên phải lấy cả
   * danh sách rồi tự tìm. Danh sách này cũng là thứ quyết định ô giá điền sẵn
   * bao nhiêu và có hiện nút "Xoá giá riêng" hay không.
   */
  const loadPricings = useCallback(async (serviceId: string, keepId: number) => {
    try {
      const list = await inventoryApi.getServicePricings(serviceId);
      if (pricingReqId.current !== keepId) return null;
      setPricings(list ?? []);
      return list ?? [];
    } catch {
      // Không đọc được bảng giá thì vẫn cho lưu tay - backend là nơi kiểm tra
      // cuối cùng. Chỉ ẩn phần gợi ý "đã có giá riêng".
      if (pricingReqId.current === keepId) setPricings([]);
      return null;
    }
  }, []);

  /**
   * Chọn dịch vụ + nạp quote và bảng giá hiện có trong một lượt.
   *
   * <p>Tách khỏi {@link loadQuote} để nút "Lưu giá" gọi lại được cả hai sau khi
   * ghi catalog mà không phải rescan danh sách dịch vụ.
   */
  const selectService = useCallback(
    (service: ServiceResponse) => {
      loadQuote(service);
      const keepId = ++pricingReqId.current;
      void loadPricings(service.id, keepId);
    },
    [loadQuote, loadPricings],
  );

  /**
   * Điền sẵn ô giá/thời lượng bằng giá trị đang có hiệu lực của phạm vi đã chọn.
   *
   * <p>Người dùng thường chỉ cần sửa một trong hai số, nên điền sẵn giúp họ
   * thấy rõ đang là bao nhiêu và tránh gõ lại từ đầu. Mỗi tầng có giá khác
   * nhau nên phải tra đúng tầng:
   *  - `EXACT` → dòng cấu hình `brand + model` của xe
   *  - `BRAND` → dòng cấu hình `brand + ALL`
   *  - `BASE`  → `base_labor_price` của chính dịch vụ
   *
   * <p>Fallback về giá trong quote khi chưa có dòng cấu hình tương ứng - đó
   * cũng chính là giá đang áp dụng thực tế cho xe.
   */
  useEffect(() => {
    if (!selected) return;
    if (pricingScope === "BASE") {
      setPricingPrice(String(selected.baseLaborPrice ?? ""));
      setPricingDuration(String(selected.duration_minutes ?? ""));
      return;
    }
    const key = pricingScope === "BRAND" ? "ALL" : modelKey;
    const existing = pricings.find(
      (p) => p.brand === brandKey && p.model === key,
    );
    if (existing) {
      setPricingPrice(String(existing.unitPrice ?? ""));
      setPricingDuration(String(existing.durationMinutes ?? ""));
      return;
    }
    // Chưa có cấu hình ở tầng này: quote đang cho biết giá thực tế áp dụng.
    if (!quote) return;
    setPricingPrice(String(quote.unitPrice ?? ""));
    setPricingDuration(String(quote.durationMinutes ?? ""));
  }, [selected, quote, pricingScope, pricings, brandKey, modelKey]);

  /**
   * Lưu giá cho xe của phiếu vào catalog dịch vụ.
   *
   * @param scope `EXACT` = đúng hãng+dòng xe, `BRAND` = cả hãng (model ALL),
   *   `BASE` = sửa giá mặc định của dịch vụ.
   */
  const savePricing = async () => {
    if (!selected || !quote) return;
    const priceStr = pricingPrice.trim();
    if (priceStr === "") {
      t.error("Vui lòng nhập đơn giá");
      return;
    }
    const price = Number(priceStr);
    if (!Number.isFinite(price) || price < 0) {
      t.error("Đơn giá phải là số không âm");
      return;
    }
    // Backend giới hạn NUMERIC(12,2): tối đa 10 chữ số nguyên, 2 thập phân.
    if (price > 9999999999.99) {
      t.error("Đơn giá vượt quá giới hạn cho phép");
      return;
    }
    if (!/^\d+(\.\d{0,2})?$/.test(priceStr)) {
      t.error("Đơn giá tối đa 2 chữ số thập phân");
      return;
    }
    const durStr = pricingDuration.trim();
    const dur = durStr === "" ? quote.durationMinutes ?? 0 : Number(durStr);
    if (!Number.isInteger(dur) || dur < 0) {
      t.error("Thời lượng phải là số nguyên không âm");
      return;
    }

    // Phạm vi theo xe bắt buộc phải có hãng - backend chuẩn hoá rỗng thành ALL
    // và sẽ ghi đè cấu hình "toàn hãng" nếu ta gửi thiếu, nên chặn ở đây.
    if (pricingScope !== "BASE" && !hasVehicleKey) {
      t.error(
        "Phiếu chưa có hãng xe - chọn 'Giá mặc định của dịch vụ' hoặc cập nhật hãng xe trước",
      );
      return;
    }

    setPricingBusy(true);
    try {
      if (pricingScope === "BASE") {
        // Giá mặc định nằm trên chính dịch vụ, không phải bảng giá theo xe.
        // PUT /api/services/{id} nhận nguyên payload nên phải gửi lại đủ field.
        await inventoryApi.updateService(selected.id, {
          categoryId: selected.categoryId,
          code: selected.code,
          name: selected.name,
          description: selected.description ?? null,
          duration_minutes: dur,
          required_techs: selected.required_techs,
          baseLaborPrice: price,
          isActive: selected.isActive,
        });
        t.success("Đã cập nhật giá mặc định của dịch vụ");
      } else {
        await inventoryApi.upsertServicePricing(selected.id, {
          brand: brandKey,
          // BRAND = áp cho toàn bộ dòng xe của hãng → model = ALL.
          model: pricingScope === "BRAND" ? "ALL" : modelKey,
          unitPrice: price,
          durationMinutes: dur,
        });
        t.success(
          pricingScope === "BRAND"
            ? `Đã lưu giá cho toàn bộ xe hãng ${brandKey}`
            : `Đã lưu giá cho ${brandKey} ${modelKey}`,
        );
      }

      // Giá/thời lượng/BOM đều đổi theo tầng giá mới → nạp lại cả hai. Ô nhập
      // tự điền lại giá trị mới qua effect prefill, không cần xoá tay.
      const keepId = ++pricingReqId.current;
      loadQuote(selected);
      await loadPricings(selected.id, keepId);
    } catch (err) {
      t.error(
        err instanceof Error ? err.message : "Không lưu được giá vào dịch vụ",
      );
    } finally {
      setPricingBusy(false);
    }
  };

  const add = async () => {
    if (!selected || !quote) return;
    if (quote.isActive === false) return;
    // Chuỗi rỗng = dùng giá catalog. Chỉ gửi khi người dùng thật sự nhập.
    const trimmed = customPrice.trim();
    let customUnitPrice: number | undefined;
    if (trimmed !== "") {
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed) || parsed < 0) {
        t.error("Đơn giá phải là số không âm");
        return;
      }
      customUnitPrice = parsed;
    }
    setBusy(true);
    try {
      await estimateApi.addService(estimateId, {
        serviceId: selected.id,
        autoExpandBom,
        ...(customUnitPrice === undefined ? {} : { customUnitPrice }),
      });
      t.success(
        customUnitPrice === undefined
          ? "Đã thêm dịch vụ vào báo giá"
          : `Đã thêm dịch vụ với đơn giá ${fmtMoney(customUnitPrice)}`,
      );
      setCustomPrice("");
      await onAdded();
    } catch (err) {
      t.error(err instanceof Error ? err.message : "Không thêm được dịch vụ");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border border-ink/8 rounded-lg p-3 mb-3 bg-bgsoft/30">
      {symptomSuggestions.length > 0 && (
        <div className="mb-2.5 p-2.5 rounded-lg bg-primary/5 border border-primary/15 space-y-1.5">
          <div className="text-xs font-semibold text-primary">
            🩺 Gợi ý dịch vụ theo triệu chứng (tham khảo — bấm để chọn nhanh, có thể bỏ qua):
          </div>
          <div className="flex flex-wrap gap-1.5">
            {symptomSuggestions.map((sg) => {
              const isRec = sg.suggestionType === "RECOMMENDED";
              return (
                <button
                  key={sg.serviceId}
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const existing = services.find((s) => s.id === sg.serviceId);
                    if (existing) {
                      selectService(existing);
                      return;
                    }
                    try {
                      const fetched = await inventoryApi.getService(sg.serviceId);
                      selectService(fetched);
                    } catch {
                      setKeyword(sg.serviceName);
                    }
                  }}
                  title={sg.reason ?? sg.serviceName}
                  className={`px-2 py-1 rounded-md text-xs border transition-colors flex items-center gap-1 ${
                    selected?.id === sg.serviceId
                      ? "bg-primary text-white border-primary"
                      : isRec
                        ? "bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100"
                        : "bg-white text-ink border-ink/15 hover:border-primary/40"
                  }`}
                >
                  <span>{isRec ? "★" : "+"}</span>
                  <span>{sg.serviceName}</span>
                  <span className="opacity-75">({fmtMoney(sg.unitPrice)})</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-3 items-start">
      <div>
      <div className="flex items-center justify-between mb-2">
        <input
          type="text"
          placeholder="Tìm dịch vụ theo tên hoặc mã..."
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          className="flex-1 h-9 px-3 rounded-lg border border-ink/15 bg-white text-sm outline-none focus:border-primary"
        />
        <button
          onClick={onClose}
          className="p-1.5 rounded-md hover:bg-bgsoft text-ink-muted ml-2"
          aria-label="Đóng"
        >
          <IconClose size={16} />
        </button>
      </div>
      <div className="max-h-96 overflow-y-auto space-y-1">
        {services.length === 0 && (
          <p className="text-xs text-ink-muted">Không tìm thấy dịch vụ.</p>
        )}
        {services.map((s) => (
          <button
            key={s.id}
            disabled={busy}
            onClick={() => selectService(s)}
            className={`w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white text-sm flex items-center justify-between gap-2 disabled:opacity-50 ${selected?.id === s.id ? "bg-primary/5" : ""}`}
          >
            <span className="truncate">
              {s.name}
              <span className="text-[11px] text-ink-muted ml-1 font-mono">
                {s.code}
              </span>
              {!s.isActive && (
                <span className="ml-1 text-[10px] text-red-500">[ngừng]</span>
              )}
            </span>
            <span className="text-xs text-ink-muted shrink-0">
              Mặc định: {fmtMoney(s.baseLaborPrice)}
            </span>
          </button>
        ))}
      </div>
      </div>

      <div>
      {!selected && (
        <div className="h-full min-h-24 rounded-lg border border-dashed border-ink/15 flex items-center justify-center px-4 text-center text-xs text-ink-muted">
          Chọn một dịch vụ bên trái để xem giá, định mức phụ tùng và xác nhận trước khi thêm.
        </div>
      )}
      {selected && (
        <div className="mt-3 border border-ink/10 rounded-lg p-3 bg-white space-y-2">
          <div className="text-sm font-semibold">{selected.name}</div>
          {quoteLoading && <p className="text-xs text-ink-muted">Đang tải báo giá...</p>}
          {quoteError && <p className="text-xs text-red-500">{quoteError}</p>}
          {quote && (
            <>
              <div className="text-xs text-ink-muted space-y-1">
                <div>Đơn giá: {fmtMoney(quote.unitPrice)} · {quote.durationMinutes ?? 0} phút · {quote.requiredTechs ?? 1} kỹ thuật viên</div>
                <div>
                  Nguồn giá:{" "}
                  <span
                    className={
                      quote.pricingSource === "EXACT"
                        ? "text-green-700 font-medium"
                        : "text-amber-700 font-medium"
                    }
                  >
                    {PRICING_SOURCE_LABEL[quote.pricingSource] ??
                      quote.pricingSource}
                  </span>{" "}
                  · Định mức phụ tùng:{" "}
                  {BOM_SOURCE_LABEL[quote.bomSource] ?? quote.bomSource}
                </div>
                {quote.bomParts?.length > 0 && (
                  <div>
                    Phụ tùng theo định mức:{" "}
                    {quote.bomParts.map((p) => `${p.partName} × ${p.quantity}`).join(", ")}
                  </div>
                )}
                {quote.isActive === false && <div className="text-red-500">Dịch vụ ngừng hoạt động</div>}
              </div>

              {/* ── Trạng thái giá: gọn, chỉ mở box khi người dùng bấm link ── */}
              {can("SERVICE_WRITE") && quote.isActive !== false && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                  {quote.pricingSource === "EXACT" ? (
                    <>
                      <span className="font-medium text-green-700">
                        ✓ Đã có giá riêng cho xe này
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPricingBox((v) => !v)}
                        className="text-primary hover:underline"
                      >
                        {showPricingBox ? "Ẩn bảng giá" : "Sửa giá"}
                      </button>
                      {(() => {
                        const exact = pricings.find(
                          (p) => p.brand === brandKey && p.model === modelKey,
                        );
                        return exact ? (
                          <button
                            type="button"
                            disabled={pricingBusy}
                            onClick={() => {
                              if (
                                !window.confirm(
                                  `Xoá giá riêng cho ${exact.brand} ${exact.model}?\n\n` +
                                    "Dịch vụ sẽ quay về dùng giá theo hãng hoặc giá mặc định.",
                                )
                              )
                                return;
                              void (async () => {
                                setPricingBusy(true);
                                try {
                                  await inventoryApi.deleteServicePricing(
                                    selected.id,
                                    exact.id,
                                  );
                                  t.success("Đã xoá giá riêng của xe này");
                                  const keepId = ++pricingReqId.current;
                                  loadQuote(selected);
                                  await loadPricings(selected.id, keepId);
                                } catch (err) {
                                  t.error(
                                    err instanceof Error
                                      ? err.message
                                      : "Không xoá được giá",
                                  );
                                } finally {
                                  setPricingBusy(false);
                                }
                              })();
                            }}
                            className="text-red-600 hover:underline disabled:opacity-50"
                          >
                            Xoá giá riêng
                          </button>
                        ) : null;
                      })()}
                    </>
                  ) : (
                    <>
                      <span className="text-amber-700">
                        Chưa có giá riêng cho xe này · đang dùng giá{" "}
                        {quote.pricingSource === "BRAND" ? "theo hãng" : "mặc định"} —
                        nên xác nhận lại với khách
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPricingBox((v) => !v)}
                        className="font-medium text-primary hover:underline"
                      >
                        {showPricingBox ? "Ẩn" : "+ Thêm giá riêng cho xe"}
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Box cấu hình giá: mở theo yêu cầu, không đẩy dài phiếu mặc định */}
              {can("SERVICE_WRITE") && quote.isActive !== false && showPricingBox && (
                <div className="border border-primary/20 rounded-lg p-2.5 bg-primary/5 space-y-2">
                  <div className="text-xs font-semibold text-primary">
                    Lưu giá vào bảng giá dịch vụ
                    <span className="ml-1 font-normal text-ink-muted">
                      {hasVehicleKey
                        ? `${brandKey}${modelKey !== "ALL" ? ` · ${modelKey}` : ""}`
                        : "Phiếu chưa có hãng xe"}
                    </span>
                  </div>
                  {quote.pricingSource === "EXACT" && (
                    <p className="text-[11px] text-ink-muted">
                      Giá riêng hiện tại: {fmtMoney(quote.unitPrice)} ·{" "}
                      {quote.durationMinutes ?? 0} phút
                    </p>
                  )}
                  <div>
                    <label className="block text-[11px] text-ink-muted mb-1">
                      Phạm vi áp dụng
                    </label>
                    <select
                      value={pricingScope}
                      onChange={(e) =>
                        setPricingScope(
                          e.target.value as "EXACT" | "BRAND" | "BASE",
                        )
                      }
                      className="w-full h-9 px-2 rounded-lg border border-ink/15 bg-white text-xs outline-none focus:border-primary"
                    >
                      <option value="EXACT" disabled={!hasVehicleKey}>
                        Chỉ xe của phiếu này
                        {hasVehicleKey
                          ? ` (${brandKey}${modelKey !== "ALL" ? ` ${modelKey}` : ""})`
                          : ""}
                      </option>
                      <option value="BRAND" disabled={!hasVehicleKey}>
                        Toàn bộ xe hãng {hasVehicleKey ? brandKey : ""}
                      </option>
                      <option value="BASE">
                        Giá mặc định của dịch vụ (mọi xe)
                      </option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-[11px] text-ink-muted">
                      Đơn giá
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        placeholder={String(
                          pricingScope === "BASE"
                            ? selected.baseLaborPrice
                            : quote.unitPrice,
                        )}
                        value={pricingPrice}
                        onChange={(e) => setPricingPrice(e.target.value)}
                        className="mt-1 w-full h-9 px-2 rounded-lg border border-ink/15 bg-white text-sm outline-none focus:border-primary"
                      />
                    </label>
                    <label className="block text-[11px] text-ink-muted">
                      Thời lượng (phút)
                      <input
                        type="number"
                        min={0}
                        step={5}
                        placeholder={String(
                          pricingScope === "BASE"
                            ? selected.duration_minutes
                            : quote.durationMinutes ?? selected.duration_minutes,
                        )}
                        value={pricingDuration}
                        onChange={(e) => setPricingDuration(e.target.value)}
                        className="mt-1 w-full h-9 px-2 rounded-lg border border-ink/15 bg-white text-sm outline-none focus:border-primary"
                      />
                    </label>
                  </div>
                  
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pricingBusy || (pricingScope !== "BASE" && !hasVehicleKey)}
                    onClick={() => void savePricing()}
                  >
                    {pricingBusy ? "Đang lưu..." : "Lưu vào bảng giá dịch vụ"}
                  </Button>
                </div>
              )}

              {/* Giá thoả thuận: link gọn, mở input khi cần giảm giá cho phiếu này */}
              <div className="text-[11px]">
                <button
                  type="button"
                  onClick={() => setShowCustomPrice((v) => !v)}
                  className="text-ink-muted hover:text-primary hover:underline"
                >
                  {showCustomPrice ? "Ẩn giá thoả thuận" : "Giá thoả thuận riêng cho phiếu này"}
                </button>
                {showCustomPrice && (
                  <label className="block mt-1.5">
                    <span className="text-ink-muted">
                      Đơn giá áp dụng (để trống = dùng giá {fmtMoney(quote.unitPrice)}):
                    </span>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      placeholder={String(quote.unitPrice)}
                      value={customPrice}
                      onChange={(e) => setCustomPrice(e.target.value)}
                      className="mt-1 w-full h-9 px-2 rounded-lg border border-ink/15 text-sm outline-none focus:border-primary"
                    />
                    <span className="text-[10px] text-ink-muted">
                      Chỉ áp dụng cho phiếu này, không đổi bảng giá dịch vụ.
                    </span>
                  </label>
                )}
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={autoExpandBom}
                  onChange={(e) => setAutoExpandBom(e.target.checked)}
                />
                Tự động thêm phụ tùng theo định mức
              </label>
              <Button size="sm" disabled={busy || quoteLoading || quote.isActive === false || !!quoteError} onClick={() => void add()}>
                <IconPlus size={13} /> Thêm
              </Button>
            </>
          )}
        </div>
      )}
      </div>
      </div>
    </div>
  );
}

function AddPartToEstimate({
  estimateId,
  onClose,
  onAdded,
}: {
  estimateId: string;
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const t = useToast();
  const [parts, setParts] = useState<PartResponse[]>([]);
  const [keyword, setKeyword] = useState("");
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>({});

  useEffect(() => {
    inventoryApi
      .listParts({ keyword: keyword || undefined, size: 30 })
      .then((page) => setParts(page.items ?? []))
      .catch(() => setParts([]));
  }, [keyword]);

  const add = async (partId: string) => {
    const quantity = qty[partId] ?? 1;
    setBusy(true);
    try {
      await estimateApi.addPart(estimateId, { partId, quantity });
      t.success("Đã thêm phụ tùng vào báo giá");
      await onAdded();
    } catch (err) {
      t.error(err instanceof Error ? err.message : "Không thêm được phụ tùng");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border border-ink/8 rounded-lg p-3 mb-3 bg-bgsoft/30">
      <div className="flex items-center justify-between mb-2">
        <input
          type="text"
          placeholder="Tìm phụ tùng theo tên hoặc SKU..."
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          className="flex-1 h-9 px-3 rounded-lg border border-ink/15 bg-white text-sm outline-none focus:border-primary"
        />
        <button
          onClick={onClose}
          className="p-1.5 rounded-md hover:bg-bgsoft text-ink-muted ml-2"
          aria-label="Đóng"
        >
          <IconClose size={16} />
        </button>
      </div>
      <div className="max-h-48 overflow-y-auto space-y-1">
        {parts.length === 0 && (
          <p className="text-xs text-ink-muted">Không tìm thấy phụ tùng.</p>
        )}
        {parts.map((p) => (
          <div
            key={p.id}
            className="px-2.5 py-1.5 rounded-lg hover:bg-white text-sm flex items-center justify-between gap-2"
          >
            <span className="truncate">
              {p.name}
              <span className="text-[11px] text-ink-muted ml-1 font-mono">
                {p.sku}
              </span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <input
                type="number"
                min={1}
                value={qty[p.id] ?? 1}
                onChange={(e) =>
                  setQty((prev) => ({
                    ...prev,
                    [p.id]: Math.max(1, Number(e.target.value) || 1),
                  }))
                }
                className="w-14 h-8 px-2 rounded-lg border border-ink/15 text-xs outline-none focus:border-primary"
              />
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => void add(p.id)}
              >
                <IconPlus size={13} />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// =========================
// Quyết định khách hàng
// =========================

function DecisionForm({
  estimate,
  pendingItems,
  onCancel,
  onSubmit,
}: {
  estimate: EstimateResponse;
  pendingItems: {
    type: "SERVICE" | "PART";
    id: string;
    label: string;
  }[];
  onCancel: () => void;
  onSubmit: (
    items: {
      itemType: "SERVICE" | "PART";
      itemId: string;
      decision: "APPROVED" | "REJECTED";
    }[],
  ) => Promise<void>;
}) {
  const [decisions, setDecisions] = useState<
    Record<string, "APPROVED" | "REJECTED">
  >({});

  const allDecided = pendingItems.every((i) => decisions[i.id]);

  return (
    <div className="w-full border border-ink/8 rounded-lg p-3 bg-white">
      <p className="text-xs text-ink-muted mb-2">
        Quyết định của khách cho từng hạng mục. Phải quyết định tất cả{" "}
        {pendingItems.length} hạng mục còn chờ - nếu bỏ sót, báo giá giữ nguyên
        trạng thái chờ duyệt.
      </p>
      <div className="space-y-1.5 max-h-56 overflow-y-auto">
        {pendingItems.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-2 text-sm"
          >
            <span className="truncate">
              <span className="text-[10px] uppercase text-ink-muted mr-1.5">
                {item.type === "SERVICE" ? "DV" : "PT"}
              </span>
              {item.label}
            </span>
            <div className="flex gap-1 shrink-0">
              <button
                onClick={() =>
                  setDecisions((prev) => ({ ...prev, [item.id]: "APPROVED" }))
                }
                className={[
                  "text-[11px] px-2 py-1 rounded-lg border font-medium transition-colors",
                  decisions[item.id] === "APPROVED"
                    ? "bg-success text-white border-success"
                    : "border-ink/15 hover:border-success",
                ].join(" ")}
              >
                Duyệt
              </button>
              <button
                onClick={() =>
                  setDecisions((prev) => ({ ...prev, [item.id]: "REJECTED" }))
                }
                className={[
                  "text-[11px] px-2 py-1 rounded-lg border font-medium transition-colors",
                  decisions[item.id] === "REJECTED"
                    ? "bg-danger text-white border-danger"
                    : "border-ink/15 hover:border-danger",
                ].join(" ")}
              >
                Từ chối
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-2 justify-end mt-3">
        <Button size="sm" variant="outline" onClick={onCancel}>
          Huỷ
        </Button>
        <Button
          size="sm"
          disabled={!allDecided}
          onClick={() =>
            void onSubmit(
              pendingItems.map((i) => ({
                itemType: i.type,
                itemId: i.id,
                decision: decisions[i.id],
              })),
            )
          }
        >
          <IconCheck size={13} /> Lưu quyết định
        </Button>
      </div>
    </div>
  );
}

// =========================
// Phân công & xuất kho
// =========================

function ServiceLineOps({
  estimate,
  workOrderId,
  onChanged,
}: {
  estimate: EstimateResponse;
  workOrderId: string;
  onChanged: () => Promise<void>;
}) {
  const t = useToast();
  const [staff, setStaff] = useState<StaffResponse[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [assignFor, setAssignFor] = useState<string | null>(null);
  // Nhóm thợ đang chọn trong panel phân công - khởi tạo từ nhóm hiện tại để
  // "đổi thợ" không phải chọn lại từ đầu.
  const [assignDraft, setAssignDraft] = useState<string[]>([]);
  const [issueQty, setIssueQty] = useState<Record<string, number>>({});
  /**
   * Kỹ thuật viên rảnh/bận theo từng dòng dịch vụ, key = service line id.
   * Lấy từ backend để không hiển thị nhầm thợ ngoài ca hoặc đang bận.
   */
  const [availability, setAvailability] = useState<
    Record<string, AvailableMechanicResponse[]>
  >({});

  /** Gán số lượng, tối thiểu 1. */
  const setQty = useCallback((lineId: string, raw: string) => {
    setIssueQty((prev) => ({
      ...prev,
      [lineId]: Math.max(1, Number(raw) || 1),
    }));
  }, []);

  const can = useCallback((a: string) => hasTokenAuthority(a), []);

  useEffect(() => {
    if (!can("SERVICE_LINE_ASSIGN")) return;
    staffApi
      .listStaff({ isActive: true, size: 50 })
      .then((page) => setStaff(page.items ?? []))
      .catch(() => setStaff([]));
  }, [can]);

  /**
   * Tải danh sách thợ rảnh cho từng dòng đang cần phân công.
   *
   * Tải cho cả dòng đã có thợ: khi bấm "Đổi thợ" vẫn cần danh sách rảnh/bận của
   * khung giờ đó, nếu không dropdown sẽ trống.
   */
  useEffect(() => {
    if (!can("SERVICE_LINE_ASSIGN")) return;
    const pending = estimate.serviceLines.filter(
      (l) =>
        (l.status === "APPROVED" || l.status === "IN_PROGRESS") &&
        !availability[l.id],
    );
    if (pending.length === 0) return;

    let cancelled = false;
    void Promise.all(
      pending.map((line) =>
        workOrderServiceLineApi
          .listAvailableMechanics(line.id)
          .then((list) => ({ id: line.id, list }))
          .catch(() => ({ id: line.id, list: [] as AvailableMechanicResponse[] })),
      ),
    ).then((results) => {
      if (cancelled) return;
      setAvailability((prev) => {
        const next = { ...prev };
        for (const { id, list } of results) next[id] = list;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can, estimate.serviceLines, availability]);

  /** Tên hiển thị của một kỹ thuật viên, ưu tiên họ tên rồi mã nhân viên. */
  const staffLabel = useCallback(
    (staffId: string | null | undefined) => {
      if (!staffId) return "-";
      const found = staff.find((s) => s.id === staffId);
      if (!found) return staffId.slice(0, 8) + "…";
      return found.fullName || found.employeeCode || staffId.slice(0, 8);
    },
    [staff],
  );

  const act = async (id: string, fn: () => Promise<unknown>, msg: string) => {
    setBusyId(id);
    try {
      await fn();
      t.success(msg);
      await onChanged();
    } catch (err) {
      t.error(err instanceof Error ? err.message : "Thao tác không thành công");
    } finally {
      setBusyId(null);
      setAssignFor(null);
    }
  };

  const approvedLines = estimate.serviceLines.filter(
    (l) => l.status === "APPROVED" || l.status === "IN_PROGRESS",
  );

  return (
    <div className="px-3 py-3 border-t border-ink/8 bg-bgsoft/10 space-y-2">
      {/* Phân công */}
      {can("SERVICE_LINE_ASSIGN") && approvedLines.length > 0 && (
        <div>
          <h5 className="text-xs font-bold text-ink-muted uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
            <IconUsers size={12} /> Phân công kỹ thuật viên
          </h5>
          <div className="space-y-1">
            {approvedLines.map((line) => {
              const required = line.requiredTechs ?? 1;
              const assigned = line.assignedTechIds ?? [];
              const options = availability[line.id] ?? [];
              const free = options.filter((o) => o.available);
              const busy = options.filter((o) => !o.available);

              return (
                <div
                  key={line.id}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="truncate text-ink">
                    {line.snapshotName ?? line.id}
                    {required > 1 && (
                      <span className="text-[11px] text-ink-muted ml-1">
                        ({assigned.length}/{required} thợ)
                      </span>
                    )}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className="text-[11px] text-ink-muted"
                      title={assigned.map((id) => staffLabel(id)).join(", ")}
                    >
                      {assigned.length > 0
                        ? `TV: ${assigned.map((id) => staffLabel(id)).join(", ")}`
                        : "chưa gán"}
                    </span>
                    {assignFor === line.id ? (
                      <div className="flex items-center gap-1">
                        <select
                          autoFocus
                          multiple={required > 1}
                          size={required > 1 ? Math.min(4, Math.max(2, options.length)) : undefined}
                          value={required > 1 ? assignDraft : (assignDraft[0] ?? "")}
                          onChange={(e) => {
                            if (required > 1) {
                              setAssignDraft(
                                Array.from(e.target.selectedOptions, (o) => o.value),
                              );
                            } else {
                              setAssignDraft(e.target.value ? [e.target.value] : []);
                            }
                          }}
                          className="h-7 px-2 rounded-lg border border-ink/15 bg-white text-[11px] outline-none focus:border-primary"
                        >
                          {required === 1 && <option value="">Chọn</option>}
                          {free.length > 0 && (
                            <optgroup label="Đang rảnh">
                              {free.map((o) => (
                                <option key={o.staffId} value={o.staffId}>
                                  {o.fullName || o.employeeCode || o.staffId.slice(0, 8)}
                                </option>
                              ))}
                            </optgroup>
                          )}
                          {busy.length > 0 && (
                            <optgroup label="Không rảnh">
                              {busy.map((o) => (
                                <option
                                  key={o.staffId}
                                  value={o.staffId}
                                  disabled
                                >
                                  {o.fullName || o.employeeCode || o.staffId.slice(0, 8)} -{" "}
                                  {o.unavailableReason}
                                </option>
                              ))}
                            </optgroup>
                          )}
                        </select>
                        <button
                          onClick={() =>
                            void act(
                              line.id,
                              () => workOrderServiceLineApi.assign(line.id, assignDraft),
                              assigned.length > 0
                                ? "Đã đổi kỹ thuật viên"
                                : "Đã phân công kỹ thuật viên",
                            )
                          }
                          disabled={assignDraft.length !== required}
                          className="text-[11px] px-2 py-1 rounded-lg bg-primary text-white disabled:opacity-40"
                          title={
                            assignDraft.length !== required
                              ? `Cần chọn đúng ${required} kỹ thuật viên`
                              : undefined
                          }
                        >
                          Lưu
                        </button>
                        <button
                          onClick={() => setAssignFor(null)}
                          className="text-[11px] px-2 py-1 rounded-lg border border-ink/15 text-ink-muted"
                        >
                          Huỷ
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => {
                          setAssignDraft(assigned);
                          setAssignFor(line.id);
                        }}
                        // Chỉ đổi được khi dòng chưa bắt đầu - backend chỉ nhận
                        // assign cho dòng APPROVED, và đổi thợ giữa chừng sẽ
                        // làm sai lịch sử ai đã làm việc.
                        disabled={line.status !== "APPROVED"}
                        title={
                          line.status !== "APPROVED"
                            ? "Dòng dịch vụ đã bắt đầu - không đổi được kỹ thuật viên"
                            : assigned.length > 0
                              ? "Đổi kỹ thuật viên"
                              : "Phân công kỹ thuật viên"
                        }
                        className="text-[11px] px-2 py-1 rounded-lg border border-ink/15 hover:border-primary text-ink-muted disabled:opacity-40 disabled:hover:border-ink/15"
                      >
                        {assigned.length > 0 ? "Đổi thợ" : "Gán"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Cấp phát phụ tùng */}
      {estimate.partLines.length > 0 &&
        (can("PART_ISSUE") || can("PART_RELEASE")) && (
          <div>
            <h5 className="text-xs font-bold text-ink-muted uppercase tracking-wider mb-1.5 flex items-center gap-1.5">
              <IconPackage size={12} /> Cấp phát phụ tùng
            </h5>
            <p className="text-[11px] text-ink-muted mb-2">
              <strong>Xuất kho</strong> = lấy phụ tùng đã giữ chỗ ra khỏi kho để
              lắp lên xe (được tính tiền). <strong>Nhả giữ chỗ</strong> = trả về
              kho phần <em>chưa</em> xuất (không tính tiền).
            </p>
            <div className="space-y-1">
              {estimate.partLines.map((line) => {
                // Backend tính phần còn lại = reserved - issued - released
                // (xem WorkOrderPartTransaction.remainingReserved). Phải khớp
                // đúng công thức này, nếu không sẽ cho xuất/trả vượt quá số
                // đang giữ chỗ và backend trả lỗi 400.
                const remaining =
                  line.reservedQuantity -
                  line.issuedQuantity -
                  line.releasedQuantity;
                return (
                  <div
                    key={line.id}
                    className="flex items-center justify-between gap-2 text-xs flex-wrap"
                  >
                    <span className="truncate text-ink">
                      {line.snapshotName ?? line.id}
                      <span className="text-[11px] text-ink-muted ml-1 font-mono">
                        giữ {line.reservedQuantity} · xuất {line.issuedQuantity}
                        {line.releasedQuantity > 0 &&
                          ` · nhả ${line.releasedQuantity}`}
                        {remaining > 0 && ` · còn ${remaining}`}
                      </span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, remaining)}
                        value={issueQty[line.id] ?? 1}
                        onChange={(e) =>
                          setQty(line.id, e.target.value)
                        }
                        disabled={remaining === 0}
                        className="w-14 h-7 px-2 rounded-lg border border-ink/15 text-[11px] outline-none focus:border-primary disabled:opacity-40"
                      />
                      {can("PART_ISSUE") && remaining > 0 && (
                        <button
                          disabled={busyId === line.id}
                          onClick={() =>
                            void act(
                              line.id,
                              () =>
                                workOrderPartApi.issue(
                                  workOrderId,
                                  line.id,
                                  clampQty(line, issueQty[line.id]),
                                ),
                              "Đã xuất phụ tùng",
                            )
                          }
                          title="Lấy phụ tùng ra khỏi kho và tính vào hóa đơn"
                          className="text-[11px] px-2 py-1 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                        >
                          Xuất kho
                        </button>
                      )}
                      {/* Nhả giữ chỗ chỉ áp dụng cho phần CHƯA xuất. Trước đây
                          nút hiện cả khi remaining = 0 nên bấm vào chỉ nhận
                          lỗi "không vượt quá phần đang giữ chỗ còn lại (0)". */}
                      {can("PART_RELEASE") && remaining > 0 && (
                        <button
                          disabled={busyId === line.id}
                          onClick={() =>
                            void act(
                              line.id,
                              () =>
                                workOrderPartApi.release(
                                  workOrderId,
                                  line.id,
                                  clampQty(line, issueQty[line.id]),
                                ),
                              "Đã nhả giữ chỗ phụ tùng",
                            )
                          }
                          title="Trả về kho phần chưa xuất - không ảnh hưởng phụ tùng đã lắp"
                          className="text-[11px] px-2 py-1 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 disabled:opacity-50"
                        >
                          Nhả giữ chỗ
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
    </div>
  );
}

// =========================
// Sub-components
// =========================

function ModalShell({
  title,
  subtitle,
  onClose,
  children,
  wide,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 bg-ink/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className={[
          "bg-white rounded-2xl w-full max-h-[90vh] overflow-y-auto p-5",
          wide ? "max-w-6xl" : "max-w-2xl",
        ].join(" ")}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-ink/8 pb-3 mb-4">
          <div className="min-w-0">
            <h3 className="font-bold text-lg truncate">{title}</h3>
            {subtitle && (
              <p className="text-xs text-ink-muted mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-bgsoft shrink-0"
            aria-label="Đóng"
          >
            <IconClose size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function InfoBox({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="text-xs text-ink-muted mb-1">{label}</div>
      <div>{children}</div>
    </div>
  );
}

function AuthorityHint({ message }: { message: string }) {
  return (
    <p className="text-xs text-ink-muted flex items-center gap-1">
      <IconWarning size={12} />
      {message}
    </p>
  );
}
