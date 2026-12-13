import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { IconShield, IconCheck, IconWarning, IconWrench } from "../../components/icons";
import Card from "../../components/Card";
import Badge from "../../components/Badge";
import { Spinner } from "../../components/Loading";
import { warrantyApi } from "../../api/endpoints/warranty";
import type { WarrantyCertificateResponse } from "../../api/types";

const PAGE_SIZE = 20;

/** Định dạng ngày kiểu Việt Nam. */
function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/**
 * Trang "Bảo hành của tôi" cho khách hàng.
 *
 * Mỗi phiếu là một hạng mục dịch vụ đã hoàn thành có bảo hành. Phiếu được
 * sinh tự động khi Work Order hoàn thành nên khách không cần đăng ký gì.
 */
export default function WarrantyList() {
  const [items, setItems] = useState<WarrantyCertificateResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  const load = useCallback(async (targetPage: number) => {
    setLoading(true);
    setError(null);
    try {
      const result = await warrantyApi.getMyCertificates(targetPage, PAGE_SIZE);
      setItems(result.items ?? []);
      setTotalPages(result.totalPages ?? 0);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không tải được danh sách phiếu bảo hành",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(page);
  }, [load, page]);

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-ink mb-1 flex items-center gap-2">
          <IconShield size={22} className="text-primary" />
          Bảo hành của tôi
        </h1>
        <p className="text-sm text-ink-muted">
          Mỗi hạng mục dịch vụ đã hoàn thành có bảo hành sẽ có một phiếu
          bảo hành riêng. Phiếu được cấp tự động khi phiếu sửa chữa hoàn tất.
        </p>
      </header>

      {loading ? (
        <div className="flex justify-center py-16">
          <Spinner size="lg" label="Đang tải phiếu bảo hành" />
        </div>
      ) : error ? (
        <Card hover={false}>
          <div className="p-10 text-center">
            <IconWarning size={40} className="mx-auto mb-3 text-amber-500" />
            <p className="text-sm text-ink-muted">{error}</p>
          </div>
        </Card>
      ) : items.length === 0 ? (
        <Card hover={false}>
          <div className="p-10 text-center text-ink-muted">
            <IconWrench size={40} className="mx-auto mb-3 text-ink-muted" />
            <p className="font-medium text-ink mb-1">Chưa có phiếu bảo hành</p>
            <p className="text-sm">
              Phiếu bảo hành được cấp sau khi bạn sửa xe tại xưởng.
            </p>
            <Link
              to="/services"
              className="inline-block mt-4 text-sm font-medium text-primary hover:underline"
            >
              Xem dịch vụ
            </Link>
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((certificate) => {
            const active = certificate.status === "ACTIVE";
            return (
              <Card key={certificate.id}>
                <div className="p-5 flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h2 className="font-semibold text-ink truncate">
                        {certificate.serviceName}
                      </h2>
                      <Badge tone={active ? "primary" : "warning"}>
                        {active ? (
                          <>
                            <IconCheck size={12} /> Còn hạn
                          </>
                        ) : (
                          <>
                            <IconWarning size={12} /> Đã hết hạn
                          </>
                        )}
                      </Badge>
                    </div>
                    <p className="text-sm text-ink-muted">
                      Phiếu sửa chữa{" "}
                      <span className="font-medium text-ink">
                        {certificate.workOrderCode}
                      </span>{" "}
                      · Bảo hành {certificate.warrantyMonths} tháng
                    </p>
                    <p className="text-xs text-ink-muted mt-1">
                      Cấp ngày {formatDate(certificate.issuedAt)} · Hết hạn ngày{" "}
                      {formatDate(certificate.expiresAt)}
                    </p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 mt-6">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={page === 0 || loading}
            className="px-3 py-1.5 rounded-lg border border-ink/10 text-sm font-medium text-ink disabled:opacity-40"
          >
            Trang trước
          </button>
          <span className="text-sm text-ink-muted">
            Trang {page + 1} / {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => p + 1)}
            disabled={page >= totalPages - 1 || loading}
            className="px-3 py-1.5 rounded-lg border border-ink/10 text-sm font-medium text-ink disabled:opacity-40"
          >
            Trang sau
          </button>
        </div>
      )}
    </div>
  );
}