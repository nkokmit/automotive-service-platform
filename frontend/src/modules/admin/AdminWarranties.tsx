/**
 * AdminWarranties - danh sách phiếu bảo hành của cửa hàng.
 *
 * Nguồn dữ liệu (work-order-service):
 *  - GET /api/warranty-certificates → danh sách phiếu bảo hành có phân trang
 *
 * Cần authority:
 *  - `WARRANTY_READ` → xem danh sách (bắt buộc để vào trang)
 *
 * Phiếu bảo hành được sinh tự động khi Work Order hoàn thành - trang này
 * chỉ đọc, không tạo/sửa/xoá được (hạn bảo hành là cam kết đã ghi với khách).
 */
import { useCallback, useEffect, useState } from "react";
import {
  IconShield,
  IconRefresh,
  IconWarning,
  IconCheck,
} from "../../components/icons";
import Badge from "../../components/Badge";
import Button from "../../components/Button";
import Card from "../../components/Card";
import { Spinner } from "../../components/Loading";
import Pagination from "../../components/Pagination";
import { warrantyApi } from "../../api/endpoints/warranty";
import type {
  WarrantyCertificateResponse,
  WarrantyStatus,
} from "../../api/types";

/** Số bản ghi mỗi trang. */
const PAGE_SIZE = 10;

const STATUS_FILTERS: { value: WarrantyStatus | null; label: string }[] = [
  { value: null, label: "Tất cả" },
  { value: "ACTIVE", label: "Còn hạn" },
  { value: "EXPIRED", label: "Đã hết hạn" },
];

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export default function AdminWarranties() {
  const [items, setItems] = useState<WarrantyCertificateResponse[]>([]);
  const [page, setPage] = useState(1);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [statusFilter, setStatusFilter] = useState<WarrantyStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await warrantyApi.listCertificates({
        status: statusFilter ?? undefined,
        page: page - 1,
        size: PAGE_SIZE,
      });
      setItems(result.items ?? []);
      setTotalElements(result.totalElements ?? 0);
      setTotalPages(result.totalPages ?? 0);
    } catch (err) {
      setItems([]);
      setError(
        err instanceof Error
          ? err.message
          : "Không tải được danh sách phiếu bảo hành từ máy chủ",
      );
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Đổi bộ lọc → quay về trang đầu. */
  const changeFilter = (next: WarrantyStatus | null) => {
    setStatusFilter(next);
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-bold text-ink mb-1 flex items-center gap-2">
            <IconShield size={20} className="text-primary" />
            Phiếu bảo hành
          </h1>
          <p className="text-sm text-ink-muted">
            Phiếu bảo hành được cấp tự động cho mỗi hạng mục dịch vụ có
            bảo hành khi phiếu sửa chữa hoàn tất.
          </p>
        </div>
        <Button variant="secondary" onClick={() => void load()} disabled={loading}>
          <IconRefresh size={14} />
          Tải lại
        </Button>
      </header>

      <div className="flex gap-2 flex-wrap">
        {STATUS_FILTERS.map((filter) => (
          <button
            key={filter.label}
            type="button"
            onClick={() => changeFilter(filter.value)}
            className={[
              "px-3 py-1.5 rounded-full text-sm font-medium border transition-colors",
              statusFilter === filter.value
                ? "bg-primary text-white border-primary"
                : "bg-white text-ink border-ink/10 hover:bg-bgsoft",
            ].join(" ")}
          >
            {filter.label}
          </button>
        ))}
      </div>


      {error ? (
        <Card hover={false}>
          <div className="p-8 text-center">
            <IconWarning size={32} className="mx-auto mb-2 text-amber-500" />
            <p className="text-sm text-ink-muted">{error}</p>
          </div>
        </Card>
      ) : loading ? (
        <div className="flex justify-center py-16">
          <Spinner size="lg" label="Đang tải danh sách phiếu bảo hành" />
        </div>
      ) : items.length === 0 ? (
        <Card hover={false}>
          <div className="p-10 text-center text-ink-muted">
            <IconShield size={36} className="mx-auto mb-3 text-ink-muted" />
            <p className="font-medium text-ink mb-1">Chưa có phiếu bảo hành</p>
            <p className="text-sm">
              Phiếu bảo hành sinh khi một Work Order có hạng mục dịch vụ có
              bảo hành được hoàn thành.
            </p>
          </div>
        </Card>
      ) : (
        <Card hover={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-muted uppercase border-b border-ink/8">
                  <th className="font-medium px-4 py-3">Khách hàng</th>
                  <th className="font-medium px-4 py-3">Xe</th>
                  <th className="font-medium px-4 py-3">Dịch vụ</th>
                  <th className="font-medium px-4 py-3">Phiếu sửa chữa</th>
                  <th className="font-medium px-4 py-3">Bảo hành</th>
                  <th className="font-medium px-4 py-3">Hết hạn</th>
                  <th className="font-medium px-4 py-3">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {items.map((certificate) => {
                  const active = certificate.status === "ACTIVE";
                  return (
                    <tr
                      key={certificate.id}
                      className="border-b border-ink/5 last:border-0"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-ink">
                          {certificate.customerName ?? "-"}
                        </div>
                        {certificate.customerPhone && (
                          <div className="text-xs text-ink-muted">
                            {certificate.customerPhone}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-ink-muted">
                        {certificate.licensePlate ?? "-"}
                      </td>
                      <td className="px-4 py-3 text-ink">
                        {certificate.serviceName}
                      </td>
                      <td className="px-4 py-3 text-ink-muted">
                        {certificate.workOrderCode}
                      </td>
                      <td className="px-4 py-3 text-ink-muted">
                        {certificate.warrantyMonths} tháng
                      </td>
                      <td className="px-4 py-3 text-ink-muted">
                        {formatDate(certificate.expiresAt)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={active ? "primary" : "warning"}>
                          {active ? (
                            <>
                              <IconCheck size={12} /> Còn hạn
                            </>
                          ) : (
                            <>
                              <IconWarning size={12} /> Hết hạn
                            </>
                          )}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {totalElements > 0 && (
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          totalItems={totalElements}
          onPageChange={setPage}
          itemLabel="phiếu bảo hành"
        />
      )}
      {totalPages > 0 && (
        <p className="text-xs text-ink-muted text-center">
          Trang {page} / {totalPages}
        </p>
      )}
    </div>
  );
}