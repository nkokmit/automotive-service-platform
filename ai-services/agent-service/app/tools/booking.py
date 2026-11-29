"""Tools for real booking-service & inventory-service integration via API Gateway."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone, tzinfo
import logging
import unicodedata
from typing import Any, Optional
import uuid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
from langchain_core.tools import tool

from app.config import get_settings
from app.tools.schemas import (
    CancelBookingInput,
    CheckSlotsInput,
    CreateBookingInput,
    ListGarageServicesInput,
    RescheduleBookingInput,
)

logger = logging.getLogger(__name__)
settings = get_settings()

_AUTH_REQUIRED_MSG = (
    "Bạn cần đăng nhập tài khoản khách hàng (có JWT token hợp lệ) để sử dụng "
    "tính năng tra cứu lịch trống và đặt lịch trực tuyến."
)


def _get_zone() -> tzinfo:
    try:
        return ZoneInfo(settings.schedule_zone_id)
    except ZoneInfoNotFoundError:
        return timezone(timedelta(hours=7))


def _is_uuid(value: str) -> bool:
    try:
        uuid.UUID(str(value).strip())
        return True
    except (ValueError, TypeError, AttributeError):
        return False


def _to_utc_iso(date_str: str, time_slot: str) -> str:
    """Convert local date + HH:MM (or ISO-8601 string) to UTC ISO-8601 `Z` format."""
    slot = time_slot.strip()
    if "T" in slot:
        dt = datetime.fromisoformat(slot.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=_get_zone())
        return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    local_dt = datetime.strptime(f"{date_str.strip()} {slot}", "%Y-%m-%d %H:%M")
    local_dt = local_dt.replace(tzinfo=_get_zone())
    return local_dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _format_local_time(iso_str: str) -> str:
    dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
    return dt.astimezone(_get_zone()).strftime("%H:%M")


def _format_local_datetime(iso_str: str) -> str:
    dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
    return dt.astimezone(_get_zone()).strftime("%H:%M ngày %d/%m/%Y")


def _build_headers(auth_token: Optional[str]) -> Optional[dict[str, str]]:
    if not auth_token or not auth_token.strip():
        return None
    token = auth_token.strip()
    if token.lower().startswith("bearer "):
        token = token[7:].strip()
    if not token:
        return None
    return {"Authorization": f"Bearer {token}"}


def _extract_envelope(resp: httpx.Response) -> tuple[bool, Any]:
    """Parse Spring Boot ApiResponse<T> envelope and HTTP errors."""
    if resp.status_code == 401:
        return False, _AUTH_REQUIRED_MSG
    if resp.status_code == 403:
        return False, "Tài khoản hiện tại không có quyền thực hiện thao tác đặt lịch này."

    try:
        payload = resp.json()
    except Exception:
        payload = None

    if resp.is_error:
        msg = payload.get("message") if isinstance(payload, dict) else None
        return False, msg or f"Lỗi từ hệ thống đặt lịch (HTTP {resp.status_code})."

    if isinstance(payload, dict) and "code" in payload:
        if payload.get("code", 0) != 0:
            return False, payload.get("message") or "Yêu cầu không thành công."
        return True, payload.get("result")

    return True, payload


def _normalize_match_text(value: str) -> str:
    nfkd = unicodedata.normalize("NFKD", value.strip().lower())
    stripped = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    return stripped.replace("đ", "d")


def _fuzzy_match_service(keyword: str, all_items: list[dict[str, Any]]) -> Optional[dict[str, Any]]:
    """Fallback matcher when exact backend keyword search returns empty."""
    norm_kw = _normalize_match_text(keyword)
    if not norm_kw:
        return None
    kw_tokens = {t for t in norm_kw.split() if len(t) > 1}
    best_item: Optional[dict[str, Any]] = None
    best_score = 0
    for item in all_items:
        name = _normalize_match_text(str(item.get("name") or ""))
        code = _normalize_match_text(str(item.get("code") or ""))
        if norm_kw in name or norm_kw == code:
            return item
        name_tokens = {t for t in name.split() if len(t) > 1}
        overlap = len(kw_tokens & name_tokens)
        if overlap > best_score:
            best_score = overlap
            best_item = item
    return best_item if best_score > 0 else None


def make_booking_tools(http_client: httpx.AsyncClient, auth_token: Optional[str] = None):
    """Factory returning booking & service-catalog tools wired to API Gateway."""
    base = settings.effective_gateway_url
    headers = _build_headers(auth_token)

    async def _fetch_services(keyword: Optional[str] = None, size: int = 20) -> tuple[bool, Any]:
        # GET /api/services is public in inventory-service (permitAll); forward JWT if available.
        params: dict[str, Any] = {"isActive": "true", "size": size}
        if keyword and keyword.strip():
            params["keyword"] = keyword.strip()
        resp = await http_client.get(
            f"{base}/api/services",
            params=params,
            headers=headers or {},
        )
        ok, result = _extract_envelope(resp)
        if not ok:
            return False, result
        items = result.get("items", []) if isinstance(result, dict) else (result or [])
        return True, items

    async def _resolve_service_ids(
        service_ids: Optional[list[str]],
        service_names: Optional[list[str]],
    ) -> tuple[bool, list[str] | str]:
        resolved: list[str] = []
        keywords: list[str] = list(service_names or [])

        for raw in service_ids or []:
            val = str(raw).strip()
            if _is_uuid(val):
                resolved.append(val)
            elif val:
                keywords.append(val)

        cached_all: Optional[list[dict[str, Any]]] = None
        for kw in keywords:
            ok, items = await _fetch_services(keyword=kw, size=5)
            if not ok:
                return False, str(items)
            if items:
                resolved.append(str(items[0]["id"]))
                continue

            if cached_all is None:
                ok_all, all_items = await _fetch_services(keyword=None, size=50)
                if not ok_all:
                    return False, str(all_items)
                cached_all = all_items if isinstance(all_items, list) else []

            matched = _fuzzy_match_service(kw, cached_all)
            if matched:
                resolved.append(str(matched["id"]))
            else:
                avail = ", ".join(str(i.get("name", "")) for i in cached_all[:8] if i.get("name"))
                hint = f" Các dịch vụ hiện có: {avail}." if avail else ""
                return False, f"Không tìm thấy dịch vụ nào khớp với '{kw}' trong danh mục garage.{hint}"

        if not resolved:
            return False, "Vui lòng chọn ít nhất một dịch vụ (gọi `list_garage_services` để xem danh sách)."

        return True, list(dict.fromkeys(resolved))

    @tool(args_schema=ListGarageServicesInput)
    async def list_garage_services(keyword: Optional[str] = None) -> str:
        """Liệt kê các dịch vụ sửa chữa/bảo dưỡng đang cung cấp từ `inventory-service` kèm ID, thời lượng và giá nhân công."""
        try:
            ok, data = await _fetch_services(keyword=keyword, size=20)
            if not ok:
                return str(data)
            if not data:
                return "Hiện chưa có dịch vụ phù hợp trong danh mục."
            lines = ["Danh sách dịch vụ hiện có tại garage:"]
            for item in data:
                price = item.get("baseLaborPrice")
                price_str = f"{int(float(price)):,} VNĐ".replace(",", ".") if price is not None else "Liên hệ"
                duration = item.get("duration_minutes") or item.get("durationMinutes") or "?"
                lines.append(
                    f"- **{item.get('name')}** (ID: `{item.get('id')}`) | "
                    f"Thời lượng: {duration} phút | Giá công từ: {price_str}"
                )
            return "\n".join(lines)
        except Exception as exc:
            logger.error("list_garage_services failed: %s", exc)
            return f"Không thể kết nối danh mục dịch vụ lúc này ({exc})."

    @tool(args_schema=CheckSlotsInput)
    async def check_slots(
        date: str,
        to_date: Optional[str] = None,
        service_ids: Optional[list[str]] = None,
        service_names: Optional[list[str]] = None,
    ) -> str:
        """Kiểm tra các khung giờ còn trống của garage từ `booking-service` theo ngày và danh sách dịch vụ."""
        if not headers:
            return _AUTH_REQUIRED_MSG
        try:
            ok_ids, resolved = await _resolve_service_ids(service_ids, service_names)
            if not ok_ids:
                return str(resolved)

            params: list[tuple[str, str]] = [
                ("from", date.strip()),
                ("to", (to_date or date).strip()),
            ]
            for sid in resolved:
                params.append(("serviceIds", sid))

            resp = await http_client.get(
                f"{base}/api/bookings/availability",
                params=params,
                headers=headers,
            )
            ok, result = _extract_envelope(resp)
            if not ok:
                return str(result)

            slots = result or []
            if not slots:
                return f"Không còn khung giờ trống nào trong khoảng {date} → {to_date or date}."

            formatted = [
                f"{_format_local_time(s['startAt'])}–{_format_local_time(s['endAt'])} ({_format_local_datetime(s['startAt'])})"
                for s in slots[:12]
                if "startAt" in s and "endAt" in s
            ]
            return (
                f"Các khung giờ còn trống ({len(slots)} khung giờ):\n- "
                + "\n- ".join(formatted)
            )
        except Exception as exc:
            logger.error("check_slots failed: %s", exc)
            return f"Không thể kiểm tra lịch trống lúc này ({exc})."

    @tool(args_schema=CreateBookingInput)
    async def create_booking(
        date: str,
        time_slot: str,
        license_plate: str,
        service_ids: Optional[list[str]] = None,
        service_names: Optional[list[str]] = None,
        notes: Optional[str] = None,
    ) -> str:
        """Tạo lịch hẹn mới trên `booking-service` (chỉ gọi sau khi đã check_slots và khách xác nhận)."""
        if not headers:
            return _AUTH_REQUIRED_MSG
        try:
            ok_ids, resolved = await _resolve_service_ids(service_ids, service_names)
            if not ok_ids:
                return str(resolved)

            start_at_utc = _to_utc_iso(date, time_slot)
            payload: dict[str, Any] = {
                "startAt": start_at_utc,
                "serviceIds": resolved,
                "licensePlate": license_plate.strip(),
            }
            if notes and notes.strip():
                payload["customerNote"] = notes.strip()

            resp = await http_client.post(
                f"{base}/api/bookings",
                json=payload,
                headers=headers,
            )
            ok, data = _extract_envelope(resp)
            if not ok:
                return str(data)

            booking_id = data.get("id", "N/A")
            plate = data.get("licensePlateSnapshot", license_plate)
            status = data.get("status", "CONFIRMED")
            start_local = _format_local_datetime(data["startAt"]) if data.get("startAt") else f"{time_slot} ngày {date}"
            services_list = ", ".join(
                s.get("serviceNameSnapshot", "") for s in (data.get("services") or []) if s.get("serviceNameSnapshot")
            )
            return (
                f"✅ Đặt lịch thành công!\n"
                f"- Mã đặt lịch: **{booking_id}**\n"
                f"- Trạng thái: **{status}**\n"
                f"- Thời gian: {start_local}\n"
                f"- Biển số xe: {plate}\n"
                f"- Dịch vụ: {services_list or ', '.join(resolved)}"
            )
        except ValueError as exc:
            return f"Định dạng ngày/giờ chưa hợp lệ (cần YYYY-MM-DD và HH:MM): {exc}"
        except Exception as exc:
            logger.error("create_booking failed: %s", exc)
            return f"Không thể tạo lịch hẹn lúc này ({exc})."

    @tool
    async def get_my_bookings() -> str:
        """Xem danh sách các lịch hẹn hiện tại của khách hàng đang đăng nhập từ `booking-service`."""
        if not headers:
            return _AUTH_REQUIRED_MSG
        try:
            resp = await http_client.get(f"{base}/api/bookings/me", headers=headers)
            ok, result = _extract_envelope(resp)
            if not ok:
                return str(result)
            bookings = result or []
            if not bookings:
                return "Bạn chưa có lịch hẹn nào trên hệ thống."
            lines = ["Danh sách lịch hẹn của bạn:"]
            for b in bookings[:10]:
                start_local = _format_local_datetime(b["startAt"]) if b.get("startAt") else "N/A"
                svc_names = ", ".join(
                    s.get("serviceNameSnapshot", "") for s in (b.get("services") or [])
                )
                lines.append(
                    f"- Mã `{b.get('id')}` | {start_local} | Biển số: {b.get('licensePlateSnapshot')} | "
                    f"Trạng thái: **{b.get('status')}** | Dịch vụ: {svc_names}"
                )
            return "\n".join(lines)
        except Exception as exc:
            logger.error("get_my_bookings failed: %s", exc)
            return f"Không thể tải danh sách lịch hẹn ({exc})."

    @tool(args_schema=CancelBookingInput)
    async def cancel_booking(booking_id: str, reason: Optional[str] = None) -> str:
        """Hủy một lịch hẹn đã đặt của khách hàng trên `booking-service`."""
        if not headers:
            return _AUTH_REQUIRED_MSG
        try:
            body = {"reason": reason.strip()} if reason and reason.strip() else {}
            resp = await http_client.post(
                f"{base}/api/bookings/{booking_id.strip()}/cancel",
                json=body,
                headers=headers,
            )
            ok, data = _extract_envelope(resp)
            if not ok:
                return str(data)
            return f"✅ Đã hủy lịch hẹn `{data.get('id', booking_id)}` (Trạng thái: **{data.get('status', 'CANCELLED')}**)."
        except Exception as exc:
            logger.error("cancel_booking failed: %s", exc)
            return f"Không thể hủy lịch hẹn lúc này ({exc})."

    @tool(args_schema=RescheduleBookingInput)
    async def reschedule_booking(booking_id: str, date: str, time_slot: str) -> str:
        """Đổi thời gian một lịch hẹn đã đặt trên `booking-service` (sau khi kiểm tra lịch trống)."""
        if not headers:
            return _AUTH_REQUIRED_MSG
        try:
            start_at_utc = _to_utc_iso(date, time_slot)
            resp = await http_client.patch(
                f"{base}/api/bookings/{booking_id.strip()}/reschedule",
                json={"startAt": start_at_utc},
                headers=headers,
            )
            ok, data = _extract_envelope(resp)
            if not ok:
                return str(data)
            start_local = (
                _format_local_datetime(data["startAt"])
                if isinstance(data, dict) and data.get("startAt")
                else f"{time_slot} ngày {date}"
            )
            return (
                f"✅ Đã đổi lịch hẹn `{data.get('id', booking_id)}` sang **{start_local}** "
                f"(Trạng thái: **{data.get('status', 'CONFIRMED')}**)."
            )
        except ValueError as exc:
            return f"Định dạng ngày/giờ chưa hợp lệ (cần YYYY-MM-DD và HH:MM): {exc}"
        except Exception as exc:
            logger.error("reschedule_booking failed: %s", exc)
            return f"Không thể đổi lịch hẹn lúc này ({exc})."

    return (
        list_garage_services,
        check_slots,
        create_booking,
        get_my_bookings,
        cancel_booking,
        reschedule_booking,
    )
