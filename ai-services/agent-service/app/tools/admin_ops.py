"""Admin & Manager operational intelligence, bottleneck alerts, and human-confirmed actions."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone, tzinfo
import logging
import time
from typing import Any, Literal, Optional
import uuid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
from fastapi import HTTPException, status
from langchain_core.tools import tool
from pydantic import BaseModel, Field

from app.config import get_settings
from app.security import AdminPrincipal

logger = logging.getLogger(__name__)
settings = get_settings()

ACTION_TTL_SECONDS = 900  # 15 minutes

AdminActionType = Literal[
    "ASSIGN_TECHNICIAN",
    "CREATE_DRAFT_PO",
    "CREATE_DRAFT_NEWS",
]


class PendingAdminAction(BaseModel):
    """Safe preview model returned to the Admin UI for explicit confirmation."""

    action_id: str
    action_type: AdminActionType
    title: str
    summary: str
    details: list[str] = Field(default_factory=list)
    required_authority: str
    target_link: str
    status: Literal["PENDING", "EXECUTED", "CANCELLED"] = "PENDING"


@dataclass
class _StoredAdminAction:
    user_id: str
    session_id: str
    created_at_ts: float
    required_authority: str
    action_type: AdminActionType
    payload: dict[str, Any]
    public_view: PendingAdminAction


_PENDING_ACTIONS: dict[str, _StoredAdminAction] = {}


def _cleanup_expired_actions() -> None:
    now = time.time()
    expired = [
        aid
        for aid, item in _PENDING_ACTIONS.items()
        if now - item.created_at_ts > ACTION_TTL_SECONDS
    ]
    for aid in expired:
        _PENDING_ACTIONS.pop(aid, None)


def _register_pending_action(
    principal: AdminPrincipal,
    session_id: str,
    action_type: AdminActionType,
    title: str,
    summary: str,
    details: list[str],
    required_authority: str,
    target_link: str,
    payload: dict[str, Any],
    capture_list: list[PendingAdminAction],
) -> PendingAdminAction:
    _cleanup_expired_actions()
    action_id = str(uuid.uuid4())
    view = PendingAdminAction(
        action_id=action_id,
        action_type=action_type,
        title=title,
        summary=summary,
        details=details,
        required_authority=required_authority,
        target_link=target_link,
        status="PENDING",
    )
    _PENDING_ACTIONS[action_id] = _StoredAdminAction(
        user_id=principal.user_id,
        session_id=session_id,
        created_at_ts=time.time(),
        required_authority=required_authority,
        action_type=action_type,
        payload=payload,
        public_view=view,
    )
    capture_list.append(view)
    return view


def _get_zone() -> tzinfo:
    try:
        return ZoneInfo(settings.schedule_zone_id)
    except ZoneInfoNotFoundError:
        return timezone(timedelta(hours=7))


def _format_vnd(amount: Any) -> str:
    try:
        val = int(round(float(amount or 0)))
        return f"{val:,} VNĐ".replace(",", ".")
    except (ValueError, TypeError):
        return "0 VNĐ"


def _parse_iso(iso_str: Optional[str]) -> Optional[datetime]:
    if not iso_str:
        return None
    try:
        dt = datetime.fromisoformat(str(iso_str).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


def _fmt_local(iso_str: Optional[str]) -> str:
    dt = _parse_iso(iso_str)
    if not dt:
        return "N/A"
    return dt.astimezone(_get_zone()).strftime("%H:%M %d/%m/%Y")


def _unwrap(resp: httpx.Response) -> tuple[bool, Any]:
    if resp.status_code == 401:
        return False, "Phiên đăng nhập không hợp lệ hoặc đã hết hạn (401)."
    if resp.status_code == 403:
        return False, "Tài khoản không có quyền truy cập dữ liệu này (403)."
    try:
        body = resp.json()
    except Exception:
        body = None
    if resp.is_error:
        msg = body.get("message") if isinstance(body, dict) else None
        return False, msg or f"HTTP {resp.status_code}"
    if isinstance(body, dict) and "code" in body:
        if body.get("code", 0) != 0:
            return False, body.get("message") or "Lỗi nghiệp vụ từ dịch vụ backend."
        return True, body.get("result")
    return True, body


async def execute_pending_admin_action(
    action_id: str,
    principal: AdminPrincipal,
    http_client: httpx.AsyncClient,
) -> dict[str, Any]:
    """Execute a human-confirmed pending action with strict ownership & RBAC re-verification."""
    _cleanup_expired_actions()
    stored = _PENDING_ACTIONS.get(action_id)
    if not stored:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Yêu cầu xác nhận không tồn tại hoặc đã hết hạn (15 phút).",
        )
    if stored.user_id != principal.user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không có quyền xác nhận thao tác do tài khoản khác khởi tạo.",
        )
    if stored.public_view.status != "PENDING":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Thao tác này đã ở trạng thái {stored.public_view.status}.",
        )
    if not principal.has_authority(stored.required_authority):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Tài khoản thiếu quyền `{stored.required_authority}` để thực thi thao tác này.",
        )

    base = settings.effective_gateway_url
    headers = principal.auth_headers
    p = stored.payload

    if stored.action_type == "ASSIGN_TECHNICIAN":
        assigned_count = 0
        errors: list[str] = []
        for line_id in p.get("service_line_ids", []):
            resp = await http_client.patch(
                f"{base}/api/work-order-service-lines/{line_id}/assign",
                json={"mechanicId": p["mechanic_id"]},
                headers=headers,
            )
            ok, res = _unwrap(resp)
            if ok:
                assigned_count += 1
            else:
                errors.append(str(res))
        if assigned_count == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Phân công thất bại: {'; '.join(errors) or 'Không có dòng dịch vụ hợp lệ'}",
            )
        stored.public_view.status = "EXECUTED"
        msg = (
            f"Đã phân công kỹ thuật viên **{p['mechanic_name']}** cho "
            f"**{assigned_count}** hạng mục của phiếu **{p['work_order_code']}**."
        )
        return {
            "action_id": action_id,
            "status": "EXECUTED",
            "message": msg,
            "target_link": stored.public_view.target_link,
        }

    if stored.action_type == "CREATE_DRAFT_PO":
        resp = await http_client.post(
            f"{base}/api/purchase-orders",
            json={
                "supplierId": p["supplier_id"],
                "note": p["note"],
                "items": p["items"],
            },
            headers=headers,
        )
        ok, res = _unwrap(resp)
        if not ok:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Không tạo được đơn nhập hàng nháp: {res}",
            )
        stored.public_view.status = "EXECUTED"
        po_code = res.get("code") or res.get("id") if isinstance(res, dict) else "DRAFT"
        return {
            "action_id": action_id,
            "status": "EXECUTED",
            "message": f"Đã tạo đơn nhập hàng nháp **{po_code}** với nhà cung cấp **{p['supplier_name']}**.",
            "target_link": "/admin/purchase-orders",
        }

    if stored.action_type == "CREATE_DRAFT_NEWS":
        resp = await http_client.post(
            f"{base}/api/news-articles",
            json={
                "categoryId": p["category_id"],
                "title": p["title"],
                "summary": p["summary"],
                "content": p["content"],
                "authorName": principal.full_name,
                "status": "DRAFT",
                "featured": False,
            },
            headers=headers,
        )
        ok, res = _unwrap(resp)
        if not ok:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Không lưu được bài viết nháp: {res}",
            )
        stored.public_view.status = "EXECUTED"
        art_id = res.get("id", "") if isinstance(res, dict) else ""
        return {
            "action_id": action_id,
            "status": "EXECUTED",
            "message": f"Đã lưu bài viết bản nháp (`DRAFT`): **{p['title']}** (ID: `{art_id}`).",
            "target_link": "/admin/news",
        }

    raise HTTPException(status_code=400, detail="Loại thao tác không hợp lệ.")


def cancel_pending_admin_action(action_id: str, principal: AdminPrincipal) -> dict[str, Any]:
    """Cancel a pending confirmation card owned by the caller."""
    _cleanup_expired_actions()
    stored = _PENDING_ACTIONS.get(action_id)
    if not stored:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Yêu cầu xác nhận không tồn tại hoặc đã hết hạn.",
        )
    if stored.user_id != principal.user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bạn không có quyền huỷ thao tác của tài khoản khác.",
        )
    stored.public_view.status = "CANCELLED"
    return {
        "action_id": action_id,
        "status": "CANCELLED",
        "message": "Đã huỷ đề xuất thao tác.",
    }


# ── Tool Input Schemas ────────────────────────────────────────────────────────


class WorkshopBriefingInput(BaseModel):
    date: Optional[str] = Field(
        None,
        description="Ngày cần tổng hợp theo định dạng YYYY-MM-DD (mặc định: hôm nay).",
    )


class RevenueQueryInput(BaseModel):
    days: int = Field(
        30,
        ge=1,
        le=365,
        description="Số ngày gần nhất cần thống kê doanh thu và hóa đơn (VD: 1, 7, 30).",
    )
    status_filter: Optional[str] = Field(
        None,
        description="Lọc theo trạng thái hóa đơn: UNPAID | PARTIALLY_PAID | PAID | VOID | REFUNDED.",
    )


class LookupProgressInput(BaseModel):
    query: str = Field(
        ...,
        min_length=2,
        max_length=80,
        description="Biển số xe (VD: '30A-222.22') hoặc mã phiếu sửa chữa (VD: 'WO-...').",
    )


class BottleneckInput(BaseModel):
    stale_hours: int = Field(
        3,
        ge=1,
        le=168,
        description="Ngưỡng số giờ để cảnh báo phiếu sửa chữa đang bị kẹt quá lâu.",
    )


class AssignTechnicianProposalInput(BaseModel):
    work_order_query: str = Field(
        ...,
        description="Mã phiếu sửa chữa (VD: 'WO-...') hoặc UUID của Work Order cần gợi ý/phân công thợ.",
    )
    preferred_mechanic_code_or_name: Optional[str] = Field(
        None,
        description="Mã hoặc tên kỹ thuật viên cụ thể nếu Quản lý chỉ định (bỏ trống để AI tự chọn người tối ưu nhất).",
    )


class DraftPurchaseOrderProposalInput(BaseModel):
    supplier_keyword: Optional[str] = Field(
        None,
        description="Tên hoặc mã nhà cung cấp ưu tiên (bỏ trống để chọn nhà cung cấp đang hoạt động đầu tiên).",
    )
    note: Optional[str] = Field(
        None,
        max_length=300,
        description="Ghi chú cho đơn nhập hàng nháp.",
    )


class DraftNewsProposalInput(BaseModel):
    title: str = Field(..., min_length=5, max_length=200, description="Tiêu đề bài viết tin tức / khuyến mãi.")
    summary: str = Field(..., min_length=10, max_length=500, description="Đoạn tóm tắt ngắn gọn của bài viết.")
    content_html: str = Field(
        ...,
        min_length=30,
        description="Nội dung chi tiết bài viết định dạng HTML sạch (<p>, <h3>, <ul>, <li>, <strong>).",
    )
    category_hint: Optional[str] = Field(
        None,
        description="Tên hoặc mã danh mục tin tức gợi ý (VD: 'Bảo dưỡng', 'Khuyến mãi').",
    )


# ── Tool Factory ──────────────────────────────────────────────────────────────


def make_admin_tools(
    http_client: httpx.AsyncClient,
    principal: AdminPrincipal,
    session_id: str,
    pending_actions_capture: list[PendingAdminAction],
) -> list[Any]:
    """Create RBAC-enforced Admin & Manager tools wired to API Gateway."""
    base = settings.effective_gateway_url
    headers = principal.auth_headers
    tz = _get_zone()

    async def _get(path: str, params: Optional[dict[str, Any]] = None) -> tuple[bool, Any]:
        try:
            resp = await http_client.get(f"{base}{path}", params=params, headers=headers)
            return _unwrap(resp)
        except Exception as exc:
            logger.warning("Admin tool GET %s failed: %s", path, exc)
            return False, f"Không kết nối được `{path}` ({exc})"

    # ── 1. Executive Briefing & BI ────────────────────────────────────────────

    @tool(args_schema=WorkshopBriefingInput)
    async def get_workshop_briefing(date: Optional[str] = None) -> str:
        """Tổng hợp nhanh tình hình điều hành toàn xưởng trong ngày (lịch hẹn, phiếu sửa chữa theo trạng thái, doanh thu & công nợ)."""
        target_day = (date or datetime.now(tz).strftime("%Y-%m-%d")).strip()

        async def _bookings_part() -> str:
            if not principal.has_authority("BOOKING_READ"):
                return "- **Lịch hẹn:** Tài khoản không có quyền `BOOKING_READ`."
            ok, data = await _get(
                "/api/staff/bookings",
                {"from": target_day, "to": target_day, "size": 100},
            )
            if not ok:
                return f"- **Lịch hẹn ({target_day}):** Lỗi tải dữ liệu ({data})."
            items = data.get("items", []) if isinstance(data, dict) else (data or [])
            counts: dict[str, int] = {}
            for b in items:
                st = str(b.get("status") or "UNKNOWN")
                counts[st] = counts.get(st, 0) + 1
            return (
                f"- **Lịch hẹn ngày {target_day}:** Tổng **{len(items)}** lịch "
                f"(Chờ đến `CONFIRMED`: **{counts.get('CONFIRMED', 0)}**, "
                f"Đã nhận xe `CHECKED_IN`: **{counts.get('CHECKED_IN', 0)}**, "
                f"Hoàn tất `FULFILLED`: **{counts.get('FULFILLED', 0)}**, "
                f"Đã huỷ/No-show: **{counts.get('CANCELLED', 0) + counts.get('NO_SHOW', 0)}**)."
            )

        async def _wo_part() -> str:
            if not principal.has_authority("WORK_ORDER_READ"):
                return "- **Phiếu sửa chữa:** Tài khoản không có quyền `WORK_ORDER_READ`."
            ok, data = await _get("/api/work-orders", {"size": 100})
            if not ok:
                return f"- **Phiếu sửa chữa:** Lỗi tải dữ liệu ({data})."
            items = data.get("items", []) if isinstance(data, dict) else (data or [])
            counts: dict[str, int] = {}
            for w in items:
                st = str(w.get("status") or "UNKNOWN")
                counts[st] = counts.get(st, 0) + 1
            active_total = (
                counts.get("CREATED", 0)
                + counts.get("DIAGNOSING", 0)
                + counts.get("PENDING_APPROVAL", 0)
                + counts.get("IN_PROGRESS", 0)
                + counts.get("PENDING_PAYMENT", 0)
            )
            return (
                f"- **Phiếu sửa chữa đang vận hành:** **{active_total}** phiếu đang mở "
                f"(`CREATED`: {counts.get('CREATED', 0)}, "
                f"`DIAGNOSING`: {counts.get('DIAGNOSING', 0)}, "
                f"`PENDING_APPROVAL`: **{counts.get('PENDING_APPROVAL', 0)}**, "
                f"`IN_PROGRESS`: **{counts.get('IN_PROGRESS', 0)}**, "
                f"`PENDING_PAYMENT`: **{counts.get('PENDING_PAYMENT', 0)}**, "
                f"Đã đóng `CLOSED`: {counts.get('CLOSED', 0)})."
            )

        async def _billing_part() -> str:
            if not principal.has_authority("INVOICE_READ"):
                return "- **Doanh thu & Hóa đơn:** Tài khoản không có quyền `INVOICE_READ`."
            ok, data = await _get("/api/invoices", {"size": 100})
            if not ok:
                return f"- **Doanh thu & Hóa đơn:** Lỗi tải dữ liệu ({data})."
            items = data.get("items", []) if isinstance(data, dict) else (data or [])
            total_paid = 0.0
            outstanding = 0.0
            unpaid_cnt = 0
            today_paid = 0.0
            for inv in items:
                st = str(inv.get("status") or "")
                if st in ("VOID", "REFUNDED"):
                    continue
                grand = float(inv.get("grandTotal") or 0)
                paid = float(inv.get("paidAmount") or 0)
                total_paid += paid
                if st in ("UNPAID", "PARTIALLY_PAID"):
                    unpaid_cnt += 1
                    outstanding += max(0.0, grand - paid)
                created_dt = _parse_iso(inv.get("createdAt"))
                if created_dt and created_dt.astimezone(tz).strftime("%Y-%m-%d") == target_day:
                    today_paid += paid
            return (
                f"- **Tài chính & Công nợ:** Đã thu trong ngày {target_day}: **{_format_vnd(today_paid)}** | "
                f"Tổng luỹ kế đã thu: **{_format_vnd(total_paid)}** | "
                f"Công nợ chưa thu: **{_format_vnd(outstanding)}** ({unpaid_cnt} hóa đơn `UNPAID`/`PARTIALLY_PAID`)."
            )

        b_str, w_str, i_str = await asyncio.gather(_bookings_part(), _wo_part(), _billing_part())
        return f"### Báo cáo tổng hợp điều hành xưởng ({target_day})\n{b_str}\n{w_str}\n{i_str}"

    @tool(args_schema=RevenueQueryInput)
    async def query_revenue_and_receivables(
        days: int = 30,
        status_filter: Optional[str] = None,
    ) -> str:
        """Thống kê doanh thu, dòng tiền đã thu và danh sách hóa đơn công nợ (`UNPAID`, `PARTIALLY_PAID`, `PAID`, `REFUNDED`)."""
        if not principal.has_authority("INVOICE_READ"):
            return "Tài khoản không có quyền `INVOICE_READ` để xem doanh thu & hóa đơn."

        params: dict[str, Any] = {"size": 100}
        if status_filter and status_filter.strip():
            params["status"] = status_filter.strip().upper()

        ok, data = await _get("/api/invoices", params)
        if not ok:
            return f"Không tải được danh sách hóa đơn: {data}"

        items = data.get("items", []) if isinstance(data, dict) else (data or [])
        cutoff = datetime.now(timezone.utc) - timedelta(days=days)
        filtered = []
        for inv in items:
            dt = _parse_iso(inv.get("createdAt"))
            if dt is None or dt >= cutoff:
                filtered.append(inv)

        if not filtered:
            return f"Không có hóa đơn nào trong {days} ngày gần nhất khớp bộ lọc."

        paid_sum = 0.0
        debt_sum = 0.0
        by_status: dict[str, int] = {}
        debt_lines: list[str] = []

        for inv in filtered:
            st = str(inv.get("status") or "UNKNOWN")
            by_status[st] = by_status.get(st, 0) + 1
            grand = float(inv.get("grandTotal") or 0)
            paid = float(inv.get("paidAmount") or 0)
            if st not in ("VOID", "REFUNDED"):
                paid_sum += paid
            if st in ("UNPAID", "PARTIALLY_PAID"):
                rem = max(0.0, grand - paid)
                debt_sum += rem
                debt_lines.append(
                    f"  • `{inv.get('code')}` ({st}): Còn nợ **{_format_vnd(rem)}** "
                    f"(Đã thu {_format_vnd(paid)} / {_format_vnd(grand)}) — [Mở hóa đơn](/admin/invoices)"
                )

        summary = [
            f"### Thống kê Doanh thu & Công nợ ({days} ngày gần nhất)",
            f"- Tổng số hóa đơn: **{len(filtered)}** ({', '.join(f'{k}: {v}' for k, v in by_status.items())})",
            f"- Tổng thực thu: **{_format_vnd(paid_sum)}**",
            f"- Tổng công nợ còn phải thu: **{_format_vnd(debt_sum)}**",
        ]
        if debt_lines:
            summary.append("- **Các hóa đơn còn công nợ cần theo dõi:**")
            summary.extend(debt_lines[:8])
        return "\n".join(summary)

    @tool(args_schema=LookupProgressInput)
    async def lookup_workshop_progress(query: str) -> str:
        """Tra cứu nhanh tiến độ sửa chữa, thợ phụ trách và chi phí theo biển số xe (VD '30A-222.22') hoặc mã phiếu ('WO-...')."""
        if not principal.has_authority("WORK_ORDER_READ"):
            return "Tài khoản không có quyền `WORK_ORDER_READ` để tra cứu phiếu sửa chữa."

        q = query.strip()
        ok_wo, wo_page = await _get("/api/work-orders", {"size": 100})
        if not ok_wo:
            return f"Không thể tra cứu Work Order: {wo_page}"
        all_wos = wo_page.get("items", []) if isinstance(wo_page, dict) else (wo_page or [])

        matched_wos: list[dict[str, Any]] = []
        vehicle_info_str = ""

        if q.upper().startswith("WO-") or len(q) == 36:
            matched_wos = [
                w for w in all_wos
                if q.lower() in str(w.get("code") or "").lower() or q.lower() == str(w.get("id") or "").lower()
            ]
        else:
            if principal.has_authority("VEHICLE_READ"):
                ok_v, v_page = await _get("/api/vehicles", {"keyword": q, "size": 5})
                v_items = v_page.get("items", []) if ok_v and isinstance(v_page, dict) else []
                if v_items:
                    veh = v_items[0]
                    vid = str(veh.get("id"))
                    vehicle_info_str = (
                        f"Xe **{veh.get('licensePlate')}** ({veh.get('make') or ''} {veh.get('model') or ''}, "
                        f"ODO: {veh.get('odometerKm') or '?'} km)"
                    )
                    matched_wos = [w for w in all_wos if str(w.get("vehicleId")) == vid]

        if not matched_wos:
            return f"Không tìm thấy phiếu sửa chữa nào khớp với `{q}`."

        staff_map: dict[str, str] = {}
        if principal.has_authority("STAFF_READ"):
            ok_st, st_page = await _get("/api/staff", {"size": 100})
            for st in (st_page.get("items", []) if ok_st and isinstance(st_page, dict) else []):
                staff_map[str(st.get("id"))] = f"{st.get('fullName')} ({st.get('employeeCode')})"

        invoices_by_wo: dict[str, dict[str, Any]] = {}
        if principal.has_authority("INVOICE_READ"):
            ok_inv, inv_page = await _get("/api/invoices", {"size": 100})
            for inv in (inv_page.get("items", []) if ok_inv and isinstance(inv_page, dict) else []):
                if inv.get("workOrderId"):
                    invoices_by_wo[str(inv["workOrderId"])] = inv

        out = [f"### Kết quả tra cứu tiến độ cho `{q}`"]
        if vehicle_info_str:
            out.append(f"- {vehicle_info_str}")

        for w in matched_wos[:3]:
            wid = str(w.get("id"))
            lines_desc: list[str] = []
            if principal.has_authority("ESTIMATE_READ"):
                ok_est, ests = await _get(f"/api/work-orders/{wid}/estimates")
                if ok_est and isinstance(ests, list) and ests:
                    latest_est = ests[0]
                    ok_ed, ed = await _get(f"/api/estimates/{latest_est.get('id')}")
                    if ok_ed and isinstance(ed, dict):
                        for sl in ed.get("serviceLines") or []:
                            tech_label = staff_map.get(str(sl.get("assignedTechId")), "Chưa phân công")
                            lines_desc.append(
                                f"    ◦ {sl.get('snapshotName') or 'Dịch vụ'}: **{sl.get('status')}** (Thợ: {tech_label})"
                            )

            inv = invoices_by_wo.get(wid)
            inv_str = (
                f"Hóa đơn `{inv.get('code')}` ({inv.get('status')}): "
                f"Đã thu {_format_vnd(inv.get('paidAmount'))} / {_format_vnd(inv.get('grandTotal'))}"
                if inv
                else "Chưa xuất hóa đơn"
            )
            out.append(
                f"- Phiếu **`{w.get('code')}`** — Trạng thái: **`{w.get('status')}`** "
                f"(Tạo lúc: {_fmt_local(w.get('createdAt'))}) — [Xem chi tiết](/admin/work-orders/{wid})\n"
                f"  • Tài chính: {inv_str}"
            )
            out.extend(lines_desc)

        return "\n".join(out)

    # ── 2. Bottlenecks & Proactive Alerts ─────────────────────────────────────

    @tool(args_schema=BottleneckInput)
    async def detect_operational_bottlenecks(stale_hours: int = 3) -> str:
        """Phát hiện các điểm nghẽn vận hành: lịch hẹn sắp trễ/quá giờ chưa check-in (nguy cơ No-show) và phiếu sửa chữa bị kẹt ở chẩn đoán / chờ duyệt báo giá."""
        now_utc = datetime.now(timezone.utc)
        today_str = now_utc.astimezone(tz).strftime("%Y-%m-%d")
        sections: list[str] = ["### Cảnh báo Tắc nghẽn & Nguy cơ Trễ tiến độ"]

        # 1. Late / at-risk bookings
        if principal.has_authority("BOOKING_READ"):
            ok_b, b_page = await _get(
                "/api/staff/bookings",
                {"status": "CONFIRMED", "from": today_str, "to": today_str, "size": 100},
            )
            if ok_b:
                b_items = b_page.get("items", []) if isinstance(b_page, dict) else (b_page or [])
                late_bookings: list[str] = []
                for b in b_items:
                    st_dt = _parse_iso(b.get("startAt"))
                    if st_dt and st_dt <= now_utc + timedelta(minutes=15):
                        diff_min = int((now_utc - st_dt).total_seconds() // 60)
                        status_note = f"đã quá giờ **{diff_min} phút**" if diff_min > 0 else f"sắp tới giờ hẹn ({-diff_min} phút nữa)"
                        late_bookings.append(
                            f"  • Biển số **{b.get('licensePlateSnapshot')}** — Hẹn lúc {_fmt_local(b.get('startAt'))} ({status_note}) chưa Check-in"
                        )
                if late_bookings:
                    sections.append(f"1. **Lịch hẹn có nguy cơ trễ / No-show ({len(late_bookings)} lịch):**")
                    sections.extend(late_bookings[:8])
                else:
                    sections.append("1. **Lịch hẹn hôm nay:** Không có lịch `CONFIRMED` nào bị trễ giờ check-in.")

        # 2. Stalled Work Orders
        if principal.has_authority("WORK_ORDER_READ"):
            ok_w, w_page = await _get("/api/work-orders", {"size": 100})
            if ok_w:
                w_items = w_page.get("items", []) if isinstance(w_page, dict) else (w_page or [])
                stalled: list[str] = []
                waiting_approval: list[str] = []
                for w in w_items:
                    st = str(w.get("status") or "")
                    if st not in ("CREATED", "DIAGNOSING", "PENDING_APPROVAL", "PENDING_PAYMENT"):
                        continue
                    ref_dt = _parse_iso(w.get("updatedAt")) or _parse_iso(w.get("createdAt"))
                    age_hrs = ((now_utc - ref_dt).total_seconds() / 3600.0) if ref_dt else 0.0
                    line = (
                        f"  • `{w.get('code')}` (`{st}`) — chờ **{age_hrs:.1f} giờ** "
                        f"([Mở phiếu](/admin/work-orders/{w.get('id')}))"
                    )
                    if st == "PENDING_APPROVAL":
                        waiting_approval.append(line)
                    elif age_hrs >= stale_hours:
                        stalled.append(line)

                if waiting_approval:
                    sections.append(f"2. **Phiếu đang chờ khách duyệt báo giá (`PENDING_APPROVAL`: {len(waiting_approval)}):**")
                    sections.extend(waiting_approval[:8])
                if stalled:
                    sections.append(f"3. **Phiếu tồn đọng quá {stale_hours} giờ ({len(stalled)}):**")
                    sections.extend(stalled[:8])
                if not waiting_approval and not stalled:
                    sections.append(f"2. **Phiếu sửa chữa:** Không có phiếu nào bị nghẽn quá {stale_hours} giờ.")

        return "\n".join(sections)

    @tool
    async def check_low_stock_alerts() -> str:
        """Kiểm tra danh sách phụ tùng dưới định mức tồn kho tối thiểu (`lowStockOnly=true`) cần nhập bổ sung."""
        if not principal.has_authority("PART_READ"):
            return "Tài khoản không có quyền `PART_READ` để kiểm tra kho phụ tùng."

        ok, page = await _get("/api/parts", {"lowStockOnly": "true", "isActive": "true", "size": 50})
        if not ok:
            return f"Không tải được cảnh báo tồn kho: {page}"

        items = page.get("items", []) if isinstance(page, dict) else (page or [])
        if not items:
            return "✅ Toàn bộ phụ tùng đang hoạt động đều đảm bảo trên định mức tồn kho tối thiểu."

        lines = [f"### Cảnh báo Phụ tùng sắp hết tồn kho ({len(items)} mã)"]
        for p in items[:15]:
            avail = p.get("availableQuantity", p.get("onHandQuantity", 0))
            on_hand = p.get("onHandQuantity", avail)
            min_lvl = p.get("minStockLevel", 0)
            lines.append(
                f"- **{p.get('name')}** (SKU: `{p.get('sku')}`) — Khả dụng: **{avail}** "
                f"(Tồn thực: {on_hand} / Định mức tối thiểu: **{min_lvl}** {p.get('unit') or ''}) "
                f"| Giá bán: {_format_vnd(p.get('sellingPrice'))}"
            )
        lines.append("\n*(Bạn có thể yêu cầu mình tạo đề xuất đơn nhập hàng nháp `DRAFT` cho các mã này).*")
        return "\n".join(lines)

    # ── 3. Decision Support & Human-Confirmed Actions ─────────────────────────

    @tool(args_schema=AssignTechnicianProposalInput)
    async def propose_technician_assignment(
        work_order_query: str,
        preferred_mechanic_code_or_name: Optional[str] = None,
    ) -> str:
        """Phân tích tải công việc & ca trực để gợi ý kỹ thuật viên tối ưu cho một phiếu sửa chữa và tạo thẻ Xác nhận phân công (không tự gán ngầm)."""
        if not principal.has_all_authorities("WORK_ORDER_READ", "ESTIMATE_READ", "STAFF_READ"):
            return "Cần các quyền `WORK_ORDER_READ`, `ESTIMATE_READ`, `STAFF_READ` để phân tích và gợi ý phân công thợ."

        q = work_order_query.strip().lower()
        ok_w, w_page = await _get("/api/work-orders", {"size": 100})
        if not ok_w:
            return f"Lỗi tra cứu Work Order: {w_page}"
        w_items = w_page.get("items", []) if isinstance(w_page, dict) else (w_page or [])
        target_wo = next(
            (
                w for w in w_items
                if q == str(w.get("id") or "").lower() or q in str(w.get("code") or "").lower()
            ),
            None,
        )
        if not target_wo:
            return f"Không tìm thấy phiếu sửa chữa `{work_order_query}`."

        wid = str(target_wo["id"])
        wo_code = str(target_wo.get("code") or wid)

        # Load service lines from approved estimate
        ok_est, ests = await _get(f"/api/work-orders/{wid}/estimates")
        assignable_lines: list[dict[str, Any]] = []
        if ok_est and isinstance(ests, list):
            for est_summary in ests:
                ok_ed, ed = await _get(f"/api/estimates/{est_summary.get('id')}")
                if ok_ed and isinstance(ed, dict):
                    for sl in ed.get("serviceLines") or []:
                        if sl.get("status") == "APPROVED":
                            assignable_lines.append(sl)

        # Load active mechanics & current workload
        ok_st, st_page = await _get("/api/staff", {"isActive": "true", "size": 50})
        if not ok_st:
            return f"Lỗi tải danh sách kỹ thuật viên: {st_page}"
        all_staff = st_page.get("items", []) if isinstance(st_page, dict) else (st_page or [])
        mechanics = [s for s in all_staff if s.get("isMechanic") is not False]
        if not mechanics:
            return "Hiện chưa có hồ sơ kỹ thuật viên nào đang hoạt động để phân công."

        available_ids: set[str] = set()
        if principal.has_authority("STAFF_SCHEDULE_READ"):
            now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            end_iso = (datetime.now(timezone.utc) + timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
            ok_av, av_list = await _get("/api/staff/availability", {"startAt": now_iso, "endAt": end_iso})
            if ok_av and isinstance(av_list, list):
                for av in av_list:
                    sid = av.get("staffId") or av.get("id")
                    if sid:
                        available_ids.add(str(sid))

        workload: dict[str, int] = {str(m["id"]): 0 for m in mechanics}
        for w in w_items:
            if w.get("status") == "IN_PROGRESS" and w.get("assignedTechId"):
                tid = str(w["assignedTechId"])
                workload[tid] = workload.get(tid, 0) + 1

        ranked = sorted(
            mechanics,
            key=lambda m: (
                0 if (not available_ids or str(m["id"]) in available_ids) else 1,
                workload.get(str(m["id"]), 0),
                str(m.get("employeeCode") or ""),
            ),
        )

        chosen = ranked[0]
        if preferred_mechanic_code_or_name and preferred_mechanic_code_or_name.strip():
            pref = preferred_mechanic_code_or_name.strip().lower()
            matched = next(
                (
                    m for m in ranked
                    if pref in str(m.get("employeeCode") or "").lower()
                    or pref in str(m.get("fullName") or "").lower()
                ),
                None,
            )
            if matched:
                chosen = matched

        ranking_lines = []
        for idx, m in enumerate(ranked[:5], 1):
            mid = str(m["id"])
            shift_tag = "Đang trong ca rảnh" if (not available_ids or mid in available_ids) else "Ngoài ca"
            ranking_lines.append(
                f"{idx}. **{m.get('fullName')}** (`{m.get('employeeCode')}`) — {shift_tag}, đang phụ trách **{workload.get(mid, 0)}** phiếu"
            )

        if not assignable_lines:
            return (
                f"### Gợi ý Kỹ thuật viên cho `{wo_code}` (Trạng thái hiện tại: `{target_wo.get('status')}`)\n"
                + "\n".join(ranking_lines)
                + "\n\n*(Lưu ý: Phiếu này hiện chưa có hạng mục dịch vụ ở trạng thái `APPROVED` nên chưa tạo nút phân công ngay. Sau khi khách duyệt báo giá, bạn có thể bấm phân công).* "
            )

        if not principal.has_authority("SERVICE_LINE_ASSIGN"):
            return (
                f"### Gợi ý Kỹ thuật viên cho `{wo_code}`\n"
                + "\n".join(ranking_lines)
                + "\n\n*(Tài khoản hiện không có quyền `SERVICE_LINE_ASSIGN` để tạo lệnh phân công).* "
            )

        line_names = [str(sl.get("snapshotName") or sl.get("id")) for sl in assignable_lines]
        action = _register_pending_action(
            principal=principal,
            session_id=session_id,
            action_type="ASSIGN_TECHNICIAN",
            title=f"Phân công {chosen.get('fullName')} → {wo_code}",
            summary=(
                f"Giao {len(assignable_lines)} hạng mục đã duyệt của phiếu {wo_code} "
                f"cho kỹ thuật viên {chosen.get('fullName')} ({chosen.get('employeeCode')})."
            ),
            details=[
                f"Phiếu sửa chữa: {wo_code}",
                f"Kỹ thuật viên đề xuất: {chosen.get('fullName')} ({chosen.get('employeeCode')})",
                f"Hạng mục: {', '.join(line_names)}",
            ],
            required_authority="SERVICE_LINE_ASSIGN",
            target_link=f"/admin/work-orders/{wid}",
            payload={
                "work_order_id": wid,
                "work_order_code": wo_code,
                "mechanic_id": str(chosen["id"]),
                "mechanic_name": f"{chosen.get('fullName')} ({chosen.get('employeeCode')})",
                "service_line_ids": [str(sl["id"]) for sl in assignable_lines],
            },
            capture_list=pending_actions_capture,
        )
        return (
            f"### Đề xuất Phân công Kỹ thuật viên cho `{wo_code}`\n"
            + "\n".join(ranking_lines)
            + f"\n\n👉 Đã tạo thẻ xác nhận phân công **`{chosen.get('fullName')}`** (Mã xác nhận: `{action.action_id[:8]}`). "
            "Vui lòng bấm nút **Xác nhận thực hiện** bên dưới nếu bạn đồng ý."
        )

    @tool(args_schema=DraftPurchaseOrderProposalInput)
    async def propose_draft_purchase_order(
        supplier_keyword: Optional[str] = None,
        note: Optional[str] = None,
    ) -> str:
        """Tạo đề xuất Đơn nhập hàng nháp (`DRAFT`) cho các phụ tùng sắp hết tồn kho (yêu cầu Quản lý bấm nút Xác nhận mới tạo đơn)."""
        if not principal.has_all_authorities("PART_READ", "SUPPLIER_READ", "PURCHASE_ORDER_WRITE"):
            return "Cần các quyền `PART_READ`, `SUPPLIER_READ`, `PURCHASE_ORDER_WRITE` để đề xuất tạo đơn nhập hàng."

        ok_p, p_page = await _get("/api/parts", {"lowStockOnly": "true", "isActive": "true", "size": 25})
        if not ok_p:
            return f"Không tải được danh sách phụ tùng sắp hết: {p_page}"
        low_parts = p_page.get("items", []) if isinstance(p_page, dict) else (p_page or [])
        if not low_parts:
            return "Hiện không có phụ tùng nào dưới mức tồn kho tối thiểu để tạo đơn nhập bù."

        ok_s, s_page = await _get("/api/suppliers", {"isActive": "true", "size": 20})
        if not ok_s:
            return f"Không tải được danh sách nhà cung cấp: {s_page}"
        suppliers = s_page.get("items", []) if isinstance(s_page, dict) else (s_page or [])
        if not suppliers:
            return "Chưa có nhà cung cấp nào đang hoạt động trong hệ thống (`/admin/suppliers`) để lập đơn nhập hàng."

        chosen_sup = suppliers[0]
        if supplier_keyword and supplier_keyword.strip():
            kw = supplier_keyword.strip().lower()
            matched_sup = next(
                (
                    s for s in suppliers
                    if kw in str(s.get("name") or "").lower() or kw in str(s.get("code") or "").lower()
                ),
                None,
            )
            if matched_sup:
                chosen_sup = matched_sup

        po_items: list[dict[str, Any]] = []
        detail_lines: list[str] = [f"Nhà cung cấp: {chosen_sup.get('name')} ({chosen_sup.get('code')})"]
        est_total = 0.0

        for part in low_parts[:10]:
            on_hand = int(part.get("onHandQuantity") or 0)
            min_lvl = int(part.get("minStockLevel") or 5)
            reorder_qty = max(min_lvl * 2 - on_hand, 5)
            selling = float(part.get("sellingPrice") or 100000)
            import_price = round(float(part.get("averageCost") or (selling * 0.7)), 0)
            if import_price <= 0:
                import_price = max(round(selling * 0.7, 0), 50000)
            est_total += reorder_qty * import_price
            po_items.append(
                {
                    "partId": str(part["id"]),
                    "quantity": reorder_qty,
                    "importPrice": import_price,
                }
            )
            detail_lines.append(
                f"{part.get('name')} ({part.get('sku')}): Nhập +{reorder_qty} {part.get('unit') or 'cái'} × {_format_vnd(import_price)}"
            )

        po_note = (note or "Đơn nhập bù tồn kho tối thiểu do Trợ lý Điều hành AI đề xuất").strip()
        action = _register_pending_action(
            principal=principal,
            session_id=session_id,
            action_type="CREATE_DRAFT_PO",
            title=f"Tạo đơn nhập hàng nháp ({len(po_items)} mã phụ tùng)",
            summary=f"Nhà cung cấp {chosen_sup.get('name')} · Tổng giá trị nhập dự kiến {_format_vnd(est_total)} (Trạng thái DRAFT).",
            details=detail_lines,
            required_authority="PURCHASE_ORDER_WRITE",
            target_link="/admin/purchase-orders",
            payload={
                "supplier_id": str(chosen_sup["id"]),
                "supplier_name": str(chosen_sup.get("name")),
                "note": po_note,
                "items": po_items,
            },
            capture_list=pending_actions_capture,
        )
        return (
            f"### Đề xuất Đơn nhập hàng nháp (`DRAFT`)\n"
            f"- Nhà cung cấp: **{chosen_sup.get('name')}** (`{chosen_sup.get('code')}`)\n"
            f"- Số dòng phụ tùng: **{len(po_items)} mã** | Tổng dự kiến: **{_format_vnd(est_total)}**\n\n"
            f"👉 Đã tạo thẻ xác nhận bên dưới (`{action.action_id[:8]}`). Bấm **Xác nhận thực hiện** để lưu đơn ở trạng thái `DRAFT`."
        )

    @tool(args_schema=DraftNewsProposalInput)
    async def propose_draft_news_article(
        title: str,
        summary: str,
        content_html: str,
        category_hint: Optional[str] = None,
    ) -> str:
        """Chuẩn bị bản nháp bài viết tin tức / khuyến mãi (`DRAFT`) và tạo thẻ xác nhận để Admin bấm lưu vào `news-service`."""
        if not principal.has_authority("NEWS_ARTICLE_WRITE"):
            return "Tài khoản không có quyền `NEWS_ARTICLE_WRITE` để soạn bài viết tin tức."

        ok_c, cats = await _get("/api/news-categories/all")
        if not ok_c or not isinstance(cats, list) or not cats:
            return "Chưa có danh mục tin tức nào trong `news-service` (`/admin/news`). Vui lòng tạo ít nhất 1 danh mục trước."

        chosen_cat = cats[0]
        if category_hint and category_hint.strip():
            hint = category_hint.strip().lower()
            matched_cat = next(
                (
                    c for c in cats
                    if hint in str(c.get("name") or "").lower() or hint in str(c.get("code") or "").lower()
                ),
                None,
            )
            if matched_cat:
                chosen_cat = matched_cat

        action = _register_pending_action(
            principal=principal,
            session_id=session_id,
            action_type="CREATE_DRAFT_NEWS",
            title=f"Lưu bài viết nháp: {title.strip()}",
            summary=f"Danh mục: {chosen_cat.get('name')} · Trạng thái cố định: DRAFT (chưa xuất bản công khai).",
            details=[
                f"Danh mục: {chosen_cat.get('name')}",
                f"Tóm tắt: {summary.strip()}",
            ],
            required_authority="NEWS_ARTICLE_WRITE",
            target_link="/admin/news",
            payload={
                "category_id": str(chosen_cat["id"]),
                "title": title.strip(),
                "summary": summary.strip(),
                "content": content_html.strip(),
            },
            capture_list=pending_actions_capture,
        )
        return (
            f"### Đã soạn xong bản thảo bài viết (`DRAFT`)\n"
            f"- **Tiêu đề:** {title.strip()}\n"
            f"- **Danh mục:** {chosen_cat.get('name')}\n"
            f"- **Tóm tắt:** {summary.strip()}\n\n"
            f"👉 Bấm nút **Xác nhận thực hiện** trên thẻ bên dưới (`{action.action_id[:8]}`) để lưu bản nháp vào mục Quản lý tin tức."
        )

    return [
        get_workshop_briefing,
        query_revenue_and_receivables,
        lookup_workshop_progress,
        detect_operational_bottlenecks,
        check_low_stock_alerts,
        propose_technician_assignment,
        propose_draft_purchase_order,
        propose_draft_news_article,
    ]
