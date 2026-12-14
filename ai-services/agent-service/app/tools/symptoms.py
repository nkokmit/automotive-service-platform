"""Tool: suggest_services_by_symptom – suggests optional/recommended garage services from DB."""
from __future__ import annotations

import logging
from typing import Optional

import httpx
from langchain_core.tools import tool
from pydantic import BaseModel, Field

from app.config import get_settings
from app.tools.damage_analysis import parse_brand_model

logger = logging.getLogger(__name__)
settings = get_settings()


class SuggestServicesBySymptomInput(BaseModel):
    symptom_query: str = Field(
        ...,
        description="Mô tả triệu chứng xe bằng tiếng Việt (VD: 'phanh kêu rít', 'điều hòa không mát', 'xe rung giật', 'móp cửa', 'xẹp lốp').",
    )
    vehicle_brand: Optional[str] = Field(
        default=None,
        description="Hãng và dòng xe nếu khách có cung cấp (VD: 'Toyota Vios', 'Mazda CX-5', 'Mercedes C200') để tra giá tham khảo DB theo xe.",
    )


def _fmt_vnd(amount: float | int | None) -> str:
    if amount is None:
        return "Liên hệ"
    return f"{int(round(float(amount))):,}".replace(",", ".") + " VNĐ"


def make_symptom_suggestion_tool(http_client: httpx.AsyncClient):
    """Factory creating the public DB-backed symptom -> service suggestion tool."""

    @tool(args_schema=SuggestServicesBySymptomInput)
    async def suggest_services_by_symptom(
        symptom_query: str,
        vehicle_brand: Optional[str] = None,
    ) -> str:
        """Gợi ý các dịch vụ sửa chữa/kiểm tra tham khảo (tùy chọn, không bắt buộc) từ DB theo triệu chứng xe và dòng xe."""
        q = (symptom_query or "").strip()
        if not q:
            return "Vui lòng mô tả triệu chứng của xe để hệ thống đề xuất dịch vụ phù hợp."

        gateway = settings.api_gateway_url.rstrip("/")
        brand, model = parse_brand_model(vehicle_brand)
        params: dict[str, str] = {"keyword": q}
        if brand:
            params["brand"] = brand
        if model:
            params["model"] = model

        try:
            resp = await http_client.get(
                f"{gateway}/api/symptoms/suggest-services",
                params=params,
                headers={"Accept": "application/json"},
                timeout=10.0,
            )
            resp.raise_for_status()
            body = resp.json()
            items = body.get("result") or body.get("data") or []
        except Exception as exc:
            logger.warning("suggest_services_by_symptom failed: %s", exc)
            return f"Không thể tra cứu gợi ý dịch vụ theo triệu chứng lúc này ({exc})."

        if not items:
            return (
                f"Chưa tìm thấy triệu chứng khớp trực tiếp với '{q}' trong bảng gợi ý. "
                "Bạn có thể khuyên khách đặt dịch vụ **Chẩn đoán tổng quát bằng máy OBD** (`CHAN_DOAN_TONG_QUAT`) "
                "để kỹ thuật viên kiểm tra trực tiếp tại xưởng."
            )

        vehicle_label = f" cho xe **{vehicle_brand.strip()}**" if vehicle_brand and vehicle_brand.strip() else ""
        lines = [
            f"### 🩺 Gợi ý dịch vụ tham khảo theo triệu chứng '{q}'{vehicle_label}",
            "*(Lưu ý: Đây là các dịch vụ đề xuất tham khảo — khách hàng có thể bỏ qua hoặc chọn thêm tùy nhu cầu, giá cuối cùng chốt sau khi kiểm tra thực tế tại xưởng)*:",
        ]
        for item in items:
            stype = str(item.get("suggestionType") or "OPTIONAL").upper()
            badge = "⭐ Khuyên kiểm tra trước" if stype == "RECOMMENDED" else "🔹 Tùy chọn tham khảo"
            name = item.get("serviceName") or "Dịch vụ"
            code = item.get("serviceCode") or ""
            sid = item.get("serviceId") or ""
            dur = item.get("durationMinutes") or 0
            price_str = _fmt_vnd(item.get("unitPrice"))
            reason = item.get("reason") or ""
            psrc = item.get("pricingSource") or "BASE"
            src_tag = " (Giá DB theo xe)" if psrc in ("EXACT", "BRAND") else ""
            lines.append(
                f"- [{badge}] **{name}** (`{code}`, ID: `{sid}`) — ~{dur} phút · **{price_str}**{src_tag}"
                + (f"\n  - *Lý do*: {reason}" if reason else "")
            )
        return "\n".join(lines)

    return suggest_services_by_symptom
