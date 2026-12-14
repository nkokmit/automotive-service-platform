"""Tool: analyze_vehicle_damage – calls damage-detection-service with image, cm2 area & vehicle-aware cost."""
from __future__ import annotations
import asyncio
import logging
from typing import Any, Optional

import httpx
from langchain_core.messages import HumanMessage
from langchain_core.tools import tool
from pydantic import BaseModel, Field

from app.agent.llm import create_router_llm
from app.config import get_settings
from app.tools.schemas import AnalyzeVehicleDamageInput

logger = logging.getLogger(__name__)
settings = get_settings()

CLASS_LABELS_VI_FALLBACK: dict[str, str] = {
    "dent": "Móp méo thân vỏ (Dent)",
    "scratch": "Trầy xước sơn (Scratch)",
    "crack": "Nứt vỡ thân vỏ / cản (Crack)",
    "glass shatter": "Nứt / Vỡ kính xe (Glass Shatter)",
    "lamp broken": "Vỡ / Hư hỏng cụm đèn (Lamp Broken)",
    "tire flat": "Xẹp lốp / Hư hỏng lốp (Tire Flat)",
}

# Danh sách từ khóa dòng xe để tự động nhận diện từ câu hỏi trong khung chat
KNOWN_VEHICLE_PATTERNS: list[tuple[str, str]] = [
    ("mercedes c300", "Mercedes C300"),
    ("mercedes c200", "Mercedes C200"),
    ("mercedes e200", "Mercedes E200"),
    ("mercedes e300", "Mercedes E300"),
    ("mercedes glc", "Mercedes GLC"),
    ("mercedes", "Mercedes-Benz"),
    ("c200", "Mercedes C200"),
    ("c300", "Mercedes C300"),
    ("glc", "Mercedes GLC"),
    ("maybach", "Mercedes-Maybach"),
    ("bmw 320i", "BMW 320i"),
    ("bmw x3", "BMW X3"),
    ("bmw x5", "BMW X5"),
    ("bmw", "BMW"),
    ("audi", "Audi"),
    ("lexus rx", "Lexus RX350"),
    ("lexus", "Lexus"),
    ("porsche", "Porsche"),
    ("volvo", "Volvo"),
    ("range rover", "Range Rover"),
    ("kia morning", "Kia Morning"),
    ("morning", "Kia Morning"),
    ("grand i10", "Hyundai Grand i10"),
    ("hyundai i10", "Hyundai Grand i10"),
    ("i10", "Hyundai Grand i10"),
    ("vinfast fadil", "VinFast Fadil"),
    ("fadil", "VinFast Fadil"),
    ("vf3", "VinFast VF3"),
    ("vf 3", "VinFast VF3"),
    ("vf5", "VinFast VF5"),
    ("vf 5", "VinFast VF5"),
    ("wigo", "Toyota Wigo"),
    ("brio", "Honda Brio"),
    ("mazda cx-5", "Mazda CX-5"),
    ("mazda cx5", "Mazda CX-5"),
    ("cx-5", "Mazda CX-5"),
    ("cx5", "Mazda CX-5"),
    ("cx-8", "Mazda CX-8"),
    ("cx8", "Mazda CX-8"),
    ("honda cr-v", "Honda CR-V"),
    ("cr-v", "Honda CR-V"),
    ("crv", "Honda CR-V"),
    ("hr-v", "Honda HR-V"),
    ("toyota camry", "Toyota Camry"),
    ("camry", "Toyota Camry"),
    ("corolla cross", "Toyota Corolla Cross"),
    ("fortuner", "Toyota Fortuner"),
    ("innova", "Toyota Innova"),
    ("santafe", "Hyundai SantaFe"),
    ("santa fe", "Hyundai SantaFe"),
    ("tucson", "Hyundai Tucson"),
    ("creta", "Hyundai Creta"),
    ("sorento", "Kia Sorento"),
    ("seltos", "Kia Seltos"),
    ("carnival", "Kia Carnival"),
    ("ford ranger", "Ford Ranger"),
    ("ranger", "Ford Ranger"),
    ("everest", "Ford Everest"),
    ("territory", "Ford Territory"),
    ("vf8", "VinFast VF8"),
    ("vf 8", "VinFast VF8"),
    ("vf9", "VinFast VF9"),
    ("vf 9", "VinFast VF9"),
    ("vf6", "VinFast VF6"),
    ("vf7", "VinFast VF7"),
    ("toyota vios", "Toyota Vios"),
    ("vios", "Toyota Vios"),
    ("honda city", "Honda City"),
    ("honda civic", "Honda Civic"),
    ("civic", "Honda Civic"),
    ("hyundai accent", "Hyundai Accent"),
    ("accent", "Hyundai Accent"),
    ("elantra", "Hyundai Elantra"),
    ("mazda 3", "Mazda 3"),
    ("mazda3", "Mazda 3"),
    ("xpander", "Mitsubishi Xpander"),
    ("xforce", "Mitsubishi Xforce"),
    ("toyota", "Toyota"),
    ("honda", "Honda"),
    ("mazda", "Mazda"),
    ("hyundai", "Hyundai"),
    ("kia", "Kia"),
    ("vinfast", "VinFast"),
    ("ford", "Ford"),
    ("mitsubishi", "Mitsubishi"),
]


def extract_vehicle_brand_from_text(text: str | None) -> str | None:
    """Trích xuất tên dòng xe từ nội dung tin nhắn của người dùng (nếu có)."""
    if not text:
        return None
    lower = f" {text.lower()} "
    for kw, canonical in KNOWN_VEHICLE_PATTERNS:
        if kw in lower:
            return canonical
    return None


# Bảng chuẩn hóa hãng xe (khớp khóa UPPERCASE trong service_vehicle_pricings của inventory-service)
_BRAND_ALIASES: list[tuple[str, str]] = [
    ("mercedes-maybach", "MERCEDES-BENZ"),
    ("mercedes-benz", "MERCEDES-BENZ"),
    ("mercedes", "MERCEDES-BENZ"),
    ("range rover", "LAND ROVER"),
    ("land rover", "LAND ROVER"),
    ("mitsubishi", "MITSUBISHI"),
    ("vinfast", "VINFAST"),
    ("hyundai", "HYUNDAI"),
    ("porsche", "PORSCHE"),
    ("toyota", "TOYOTA"),
    ("honda", "HONDA"),
    ("mazda", "MAZDA"),
    ("lexus", "LEXUS"),
    ("volvo", "VOLVO"),
    ("ford", "FORD"),
    ("audi", "AUDI"),
    ("bmw", "BMW"),
    ("kia", "KIA"),
]

_MODEL_NORMALIZE: dict[str, str] = {
    "CX5": "CX-5",
    "CX8": "CX-8",
    "CRV": "CR-V",
    "HRV": "HR-V",
    "SANTA FE": "SANTAFE",
    "I10": "GRAND I10",
    "VF 3": "VF3",
    "VF 5": "VF5",
    "VF 6": "VF6",
    "VF 7": "VF7",
    "VF 8": "VF8",
    "VF 9": "VF9",
    "MAZDA3": "3",
}

# Ánh xạ 6 lớp nhận diện hư hỏng YOLOv8s-seg -> mã dịch vụ thực tế trong inventory-service (V7 + V11)
DAMAGE_CLASS_TO_SERVICE_CODES: dict[str, dict[str, list[str]]] = {
    "dent": {
        "low": ["GO_MOP_KHONG_SON", "SON_CAN_VA", "GO_MOP_THAN_VO"],
        "medium": ["GO_MOP_THAN_VO", "SON_CAN_VA"],
        "high": ["GO_MOP_NANG_SON_CHI_TIET", "GO_MOP_THAN_VO"],
        "default": ["GO_MOP_THAN_VO", "GO_MOP_KHONG_SON"],
    },
    "scratch": {
        "low": ["PHUC_HOI_NHE_NGOAI_THAT", "SVC-POLISH", "SON_DAM_CUC_BO"],
        "medium": ["SON_DAM_CUC_BO", "SUA_VET_XUOC"],
        "high": ["SON_PHUC_HOI_SAU", "SUA_VET_XUOC"],
        "default": ["SON_DAM_CUC_BO", "SUA_VET_XUOC", "PHUC_HOI_NHE_NGOAI_THAT"],
    },
    "crack": {
        "high": ["THAY_CAN_TRUOC_SAU", "SUA_CAN_BUMPER"],
        "default": ["SUA_CAN_BUMPER", "THAY_CAN_TRUOC_SAU"],
    },
    "glass shatter": {
        "low": ["SUA_KINH_CHAN_GIO", "THAY_KINH_CHAN_GIO"],
        "default": ["THAY_KINH_CHAN_GIO", "SUA_KINH_CHAN_GIO"],
    },
    "lamp broken": {
        "low": ["SUA_CUM_DEN_NGOAI_THAT", "THAY_CUM_DEN_PHA"],
        "default": ["THAY_CUM_DEN_PHA", "SUA_CUM_DEN_NGOAI_THAT", "THAY_CUM_DEN_HAU"],
    },
    "tire flat": {
        "low": ["VA_DAP_LOP", "CAN_BANG_DONG_BANH"],
        "medium": ["THAY_LOP_DU_PHONG", "VA_DAP_LOP"],
        "high": ["THAY_LOP_MOI", "THAY_LOP_DU_PHONG"],
        "default": ["VA_DAP_LOP", "THAY_LOP_MOI"],
    },
}

# Các bậc dịch vụ tham khảo theo từng tình trạng (nhẹ / vừa / nặng) để AI tư vấn chi tiết theo dòng xe
DAMAGE_CLASS_TIER_OPTIONS: dict[str, list[tuple[str, str]]] = {
    "dent": [
        ("Móp nhẹ (chưa tróc sơn – kéo móp PDR)", "GO_MOP_KHONG_SON"),
        ("Móp vừa (gò nắn & phục hồi thân vỏ)", "GO_MOP_THAN_VO"),
        ("Móp nặng (gò nắn khung vỏ & sơn lại toàn chi tiết)", "GO_MOP_NANG_SON_CHI_TIET"),
    ],
    "scratch": [
        ("Xước nhẹ lớp bóng (đánh bóng xóa xước)", "PHUC_HOI_NHE_NGOAI_THAT"),
        ("Xước vừa vào sơn màu (sơn dặm cục bộ)", "SON_DAM_CUC_BO"),
        ("Xước rộng 1 chi tiết (sơn sửa toàn bề mặt)", "SUA_VET_XUOC"),
        ("Xước sâu chạm tôn / nhiều vị trí (sơn phục hồi chuyên sâu)", "SON_PHUC_HOI_SAU"),
    ],
    "tire flat": [
        ("Xẹp nhẹ / dính đinh mặt lốp (vá lốp & kiểm tra rò khí)", "VA_DAP_LOP"),
        ("Xẹp lốp / rò van / cong mâm (kiểm tra mâm & thay lốp dự phòng)", "THAY_LOP_DU_PHONG"),
        ("Rách hông / phồng / nổ lốp (thay mới 1 lốp & cân bằng động)", "THAY_LOP_MOI"),
    ],
}

_SEVERITY_RANK = {"low": 1, "medium": 2, "high": 3, "critical": 4}


def parse_brand_model(vehicle_brand: str | None) -> tuple[str | None, str | None]:
    """Tách chuỗi dòng xe (VD: 'Toyota Vios', 'Mercedes C200') thành (BRAND, MODEL) viết hoa."""
    if not vehicle_brand:
        return None, None
    raw = " ".join(vehicle_brand.strip().split())
    if not raw or "phổ thông" in raw.lower() or "mặc định" in raw.lower():
        return None, None

    lower = raw.lower()
    for alias, canonical_brand in _BRAND_ALIASES:
        if lower == alias:
            return canonical_brand, None
        if lower.startswith(alias + " "):
            rest = raw[len(alias):].strip().upper()
            rest = _MODEL_NORMALIZE.get(rest, rest)
            return canonical_brand, (rest or None)

    parts = raw.split(" ", 1)
    brand = parts[0].upper()
    model = parts[1].strip().upper() if len(parts) > 1 else None
    if model:
        model = _MODEL_NORMALIZE.get(model, model)
    return brand, model


async def enrich_damage_report_with_db_pricing(
    http_client: httpx.AsyncClient,
    report_data: dict[str, Any],
    vehicle_brand: Optional[str] = None,
    auth_token: Optional[str] = None,
) -> dict[str, Any]:
    """Tra dịch vụ thật và giá tham khảo theo hãng/dòng xe từ inventory-service để gắn vào báo cáo hư hỏng."""
    damages = report_data.get("damages") or []
    if not damages:
        return report_data

    gateway = settings.api_gateway_url.rstrip("/")
    headers: dict[str, str] = {"Accept": "application/json"}
    if auth_token:
        tok = auth_token.strip()
        if not tok.lower().startswith("bearer "):
            tok = f"Bearer {tok}"
        headers["Authorization"] = tok

    try:
        svc_resp = await http_client.get(
            f"{gateway}/api/services",
            params={"isActive": "true", "size": 100},
            headers=headers,
            timeout=10.0,
        )
        svc_resp.raise_for_status()
        body = svc_resp.json()
        result_obj = body.get("result") or body.get("data") or {}
        service_items: list[dict[str, Any]] = result_obj.get("items") or result_obj.get("content") or []
    except Exception as exc:
        logger.warning("Could not load services from inventory-service for DB pricing: %s", exc)
        return report_data

    if not service_items:
        return report_data

    by_code: dict[str, dict[str, Any]] = {
        str(s.get("code") or "").strip().upper(): s
        for s in service_items
        if s.get("code")
    }

    # Gom mức độ cao nhất cho mỗi class hư hỏng được phát hiện
    class_highest_sev: dict[str, str] = {}
    for d in damages:
        cname = str(d.get("class_name") or "").strip().lower()
        sev = str(d.get("severity") or "medium").strip().lower()
        if not cname:
            continue
        prev = class_highest_sev.get(cname)
        if prev is None or _SEVERITY_RANK.get(sev, 2) > _SEVERITY_RANK.get(prev, 0):
            class_highest_sev[cname] = sev

    effective_brand_text = vehicle_brand or report_data.get("vehicle_info")
    brand, model = parse_brand_model(effective_brand_text)

    matched_pairs: list[tuple[str, dict[str, Any]]] = []
    seen_service_ids: set[str] = set()
    for cname, sev in class_highest_sev.items():
        mapping = DAMAGE_CLASS_TO_SERVICE_CODES.get(cname)
        if not mapping:
            continue
        candidate_codes = mapping.get(sev) or mapping.get("default") or []
        chosen: dict[str, Any] | None = None
        for code in candidate_codes:
            if code in by_code:
                chosen = by_code[code]
                break
        if chosen and str(chosen.get("id")) not in seen_service_ids:
            seen_service_ids.add(str(chosen["id"]))
            matched_pairs.append((cname, chosen))

    if not matched_pairs:
        return report_data

    async def _fetch_quote(svc: dict[str, Any]) -> dict[str, Any] | None:
        params: dict[str, str] = {}
        if brand:
            params["brand"] = brand
        if model:
            params["model"] = model
        try:
            q_resp = await http_client.get(
                f"{gateway}/api/services/{svc['id']}/quote",
                params=params,
                headers=headers,
                timeout=8.0,
            )
            if q_resp.status_code == 200:
                q_body = q_resp.json()
                return q_body.get("result") or q_body.get("data")
        except Exception as exc:
            logger.debug("Quote fetch failed for service %s: %s", svc.get("id"), exc)
        return None

    # Gom thêm các dịch vụ theo từng bậc tình trạng (nhẹ / vừa / nặng) để tra giá 1 lượt duy nhất
    quote_targets: dict[str, dict[str, Any]] = {
        str(svc["id"]): svc for _, svc in matched_pairs
    }
    for cname in class_highest_sev:
        for _, tier_code in DAMAGE_CLASS_TIER_OPTIONS.get(cname, []):
            tier_svc = by_code.get(tier_code)
            if tier_svc:
                quote_targets[str(tier_svc["id"])] = tier_svc

    target_list = list(quote_targets.values())
    quote_results = await asyncio.gather(*[_fetch_quote(svc) for svc in target_list])
    quote_by_id: dict[str, dict[str, Any] | None] = {
        str(svc["id"]): q for svc, q in zip(target_list, quote_results)
    }

    db_recommended: list[dict[str, Any]] = []
    total_db_price = 0
    for cname, svc in matched_pairs:
        quote = quote_by_id.get(str(svc["id"]))
        unit_price = float(
            (quote.get("unitPrice") if isinstance(quote, dict) and quote.get("unitPrice") is not None else None)
            or svc.get("baseLaborPrice")
            or 0
        )
        duration_min = int(
            (quote.get("durationMinutes") if isinstance(quote, dict) and quote.get("durationMinutes") is not None else None)
            or svc.get("duration_minutes")
            or 60
        )
        pricing_source = (quote.get("pricingSource") if isinstance(quote, dict) else None) or "BASE"
        price_int = int(round(unit_price))
        total_db_price += price_int

        label_vi = CLASS_LABELS_VI_FALLBACK.get(cname, cname)
        vehicle_display = f"{brand} {model}".strip() if brand and model else (brand or "xe phổ thông")
        if pricing_source == "EXACT":
            source_note = f"Giá niêm yết DB cho {vehicle_display}"
        elif pricing_source == "BRAND":
            source_note = f"Giá niêm yết DB theo hãng {brand}"
        else:
            source_note = "Giá công cơ sở niêm yết tại xưởng"

        db_recommended.append({
            "id": str(svc["id"]),
            "service_id": str(svc["id"]),
            "code": svc.get("code"),
            "name": svc.get("name"),
            "category": svc.get("categoryName") or "Sửa chữa",
            "estimated_price_vnd": price_int,
            "duration_minutes": duration_min,
            "pricing_source": pricing_source,
            "damage_class": cname,
            "link": f"/services?keyword={svc.get('code') or svc.get('name')}",
            "reason": f"Khắc phục {label_vi} · {source_note}",
        })

    # Tạo bảng giá phân cấp theo từng tình trạng (móp / sơn / lốp) đúng dòng xe để AI tư vấn chi tiết
    tier_pricing_options: dict[str, list[dict[str, Any]]] = {}
    for cname in class_highest_sev:
        tiers = DAMAGE_CLASS_TIER_OPTIONS.get(cname)
        if not tiers:
            continue
        rows: list[dict[str, Any]] = []
        for tier_label, tier_code in tiers:
            tier_svc = by_code.get(tier_code)
            if not tier_svc:
                continue
            q = quote_by_id.get(str(tier_svc["id"]))
            u_price = float(
                (q.get("unitPrice") if isinstance(q, dict) and q.get("unitPrice") is not None else None)
                or tier_svc.get("baseLaborPrice")
                or 0
            )
            dur = int(
                (q.get("durationMinutes") if isinstance(q, dict) and q.get("durationMinutes") is not None else None)
                or tier_svc.get("duration_minutes")
                or 60
            )
            rows.append({
                "tier_label": tier_label,
                "service_id": str(tier_svc["id"]),
                "code": tier_svc.get("code"),
                "name": tier_svc.get("name"),
                "unit_price_vnd": int(round(u_price)),
                "duration_minutes": dur,
                "pricing_source": (q.get("pricingSource") if isinstance(q, dict) else None) or "BASE",
            })
        if rows:
            tier_pricing_options[cname] = rows

    if db_recommended:
        report_data["recommended_items"] = db_recommended
        report_data["db_pricing_applied"] = True
        report_data["db_reference_total_vnd"] = total_db_price
        if tier_pricing_options:
            report_data["tier_pricing_options"] = tier_pricing_options
        if brand:
            report_data["matched_vehicle_brand"] = brand
        if model:
            report_data["matched_vehicle_model"] = model

    return report_data


def _fmt_vnd(amount: int | float) -> str:
    return f"{int(amount):,}".replace(",", ".") + " VNĐ"


def _is_valid_http_url(url: str | None) -> bool:
    if not url:
        return False
    u = url.strip().lower()
    if not (u.startswith("http://") or u.startswith("https://")):
        return False
    fake_domains = ("example.com", "placeholder", "attached_image", "localhost/image", "your-image")
    return not any(fd in u for fd in fake_domains)


def _is_valid_b64(b64: str | None) -> bool:
    if not b64:
        return False
    clean = b64.strip()
    if "," in clean and clean.startswith("data:"):
        clean = clean.split(",", 1)[1].strip()
    return len(clean) >= 128 and " " not in clean[:64]


def format_damage_report_text(data: dict[str, Any]) -> str:
    """Format DetectionResponse JSON into a comprehensive Vietnamese assessment with cm2 area & vehicle pricing."""
    summary = data.get("summary", "Không có kết quả")
    overall = data.get("overall_severity", "unknown")
    damages = data.get("damages", [])
    num = data.get("num_detections", 0)
    ms = data.get("processing_time_ms", 0)
    img_w = data.get("image_width", 0)
    img_h = data.get("image_height", 0)

    vehicle_info = data.get("vehicle_info", "Xe phổ thông (Mặc định)")
    segment_label_vi = data.get("segment_label_vi", "Sedan / Hatchback phổ thông (Hệ số 1.0x)")
    price_multiplier = data.get("price_multiplier", 1.0)

    total_area_ratio = data.get("total_area_ratio", 0.0)
    total_mask_px = data.get("total_mask_area_px", 0)
    total_area_cm2 = data.get("total_estimated_area_cm2", 0.0)
    subtotal_est = data.get("subtotal_cost_vnd", 0)
    combo_discount = data.get("combo_discount_vnd", 0)
    combo_note = data.get("combo_discount_note", "")
    total_est = data.get("total_estimated_cost_vnd", 0)
    total_min = data.get("total_min_cost_vnd", 0)
    total_max = data.get("total_max_cost_vnd", 0)
    recommended_items = data.get("recommended_items", [])
    overall_assessment = data.get("overall_assessment", "")

    if not damages:
        img_count = data.get("image_count", 1)
        count_str = f" ({img_count} ảnh)" if img_count and img_count > 1 else ""
        return (
            f"✅ **Kết quả phân tích ảnh xe ({vehicle_info}){count_str}**: Không phát hiện vùng hư hỏng ngoại thất rõ ràng trên ảnh.\n"
            "- Các vết nhận diện (móp, trầy xước, nứt, vỡ kính/đèn, xẹp lốp): **0**\n"
            "- Nếu xe thực tế có vết xước mảnh hoặc ở góc khuất/thiếu sáng, vui lòng chụp cận hơn ở nơi đủ sáng hoặc đặt lịch kiểm tra trực tiếp tại xưởng.\n"
            f"- Thời gian xử lý AI: {ms:.0f}ms"
        )

    severity_vi = {
        "low": "Nhẹ (LOW)",
        "medium": "Trung bình (MEDIUM)",
        "high": "Nặng (HIGH)",
        "critical": "Rất nghiêm trọng (CRITICAL)",
    }.get(overall, overall.upper())

    img_count = data.get("image_count", 1)
    header_title = (
        f"🔍 **BÁO CÁO PHÂN TÍCH TỔNG HỢP {img_count} ẢNH HƯ HỎNG & ĐỊNH GIÁ THEO DÒNG XE**"
        if img_count and img_count > 1
        else "🔍 **BÁO CÁO PHÂN TÍCH DIỆN TÍCH HƯ HỎNG & ĐỊNH GIÁ THEO DÒNG XE**"
    )
    lines = [
        header_title,
        f"- **Dòng xe áp dụng**: **{vehicle_info}** - *{segment_label_vi}* (Hệ số đơn giá: **{price_multiplier:.2g}x**)",
        f"- **Mức độ hư hỏng tổng thể**: {severity_vi} ({num} vùng hư hỏng"
        + (f" trên {img_count} ảnh)" if img_count and img_count > 1 else f", ảnh {img_w}×{img_h} px)"),
        f"- **Tổng diện tích bị hư hỏng thực tế**: **~{total_area_cm2} cm²** (Chiếm **{total_area_ratio:.2%}** ảnh | **{total_mask_px:,} pixel**)",
    ]

    if combo_discount > 0:
        lines.extend([
            f"- **Tạm tính từng vùng**: {_fmt_vnd(subtotal_est)}",
            f"- **Chiết khấu gộp Combo đồng sơn**: **-{_fmt_vnd(combo_discount)}** ({combo_note})",
        ])

    lines.extend([
        f"- **Tổng chi phí sửa chữa dự kiến**: **{_fmt_vnd(total_est)}** (Khoảng giá tham khảo: {_fmt_vnd(total_min)} – {_fmt_vnd(total_max)})",
        "",
        "### 📋 Chi tiết diện tích (cm², %, px) & Báo giá từng hạng mục:",
    ])

    for idx, d in enumerate(damages, 1):
        sev = d.get("severity", "low")
        severity_emoji = {"low": "🟡", "medium": "🟠", "high": "🔴"}.get(sev, "⚪")
        sev_label = {"low": "Nhẹ", "medium": "Trung bình", "high": "Nặng"}.get(sev, sev)
        cname = d.get("class_name", "unknown")
        label_vi = d.get("class_label_vi") or CLASS_LABELS_VI_FALLBACK.get(cname, cname)
        area_pct = d.get("area_ratio", 0.0)
        area_cm2 = d.get("estimated_area_cm2", 0.0)
        dims_str = d.get("dimensions_cm_str", "")
        bbox_pct = d.get("bbox_area_ratio", 0.0)
        mask_px = d.get("mask_area_px", 0)
        base_cost = d.get("base_cost_vnd", 0)
        est_cost = d.get("estimated_cost_vnd", 0)
        min_cost = d.get("min_cost_vnd", 0)
        max_cost = d.get("max_cost_vnd", 0)
        unit_note = d.get("unit_price_note", "")
        plan = d.get("repair_recommendation", "Kiểm tra trực tiếp tại garage để xác định phương án.")

        img_idx = d.get("image_index")
        img_tag = f" `[Ảnh #{img_idx}]`" if img_idx and data.get("image_count", 1) > 1 else ""
        lines.extend([
            f"{idx}. {severity_emoji} **{label_vi}**{img_tag} (Độ tin cậy: {d.get('confidence', 0):.0%})",
            f"   - **Diện tích bị hư hỏng**: **~{area_cm2} cm²** ({dims_str}) | Chiếm **{area_pct:.2%}** ảnh ({mask_px:,} px) | BBox: {bbox_pct:.2%}",
            f"   - **Đánh giá mức độ**: {sev_label} (`{sev.upper()}`)",
            f"   - **Phương án khắc phục**: {plan}",
            f"   - **Cách tính giá**: {unit_note}" if unit_note else f"   - **Giá chuẩn cơ sở**: {_fmt_vnd(base_cost)}",
            f"   - **Thành tiền dự kiến**: **{_fmt_vnd(est_cost)}** (Dao động: {_fmt_vnd(min_cost)} – {_fmt_vnd(max_cost)})",
        ])

    if recommended_items:
        has_db = bool(data.get("db_pricing_applied"))
        header = (
            "### 🛠️ Dịch vụ đề xuất & Giá tham khảo theo DB xưởng:"
            if has_db
            else "### 🛠️ Gói Dịch vụ & Phụ tùng khuyến nghị trên hệ thống:"
        )
        lines.extend(["", header])
        for item in recommended_items:
            dur = item.get("duration_minutes")
            dur_str = f" (~{dur} phút)" if dur else ""
            lines.append(
                f"- **{item.get('name')}** ({item.get('category')}){dur_str} – Giá tham khảo: **{_fmt_vnd(item.get('estimated_price_vnd', 0))}** | *{item.get('reason')}*"
            )
        if has_db and data.get("db_reference_total_vnd"):
            lines.append(
                f"- **Tổng giá dịch vụ tham khảo theo bảng giá DB**: **{_fmt_vnd(data['db_reference_total_vnd'])}**"
            )

    tier_options = data.get("tier_pricing_options") or {}
    if tier_options:
        lines.extend([
            "",
            f"### 📊 Bảng giá tham khảo theo từng tình trạng cho **{vehicle_info}** (DB xưởng):",
        ])
        for cname, rows in tier_options.items():
            label_vi = CLASS_LABELS_VI_FALLBACK.get(cname, cname)
            lines.append(f"- **{label_vi}**:")
            for r in rows:
                lines.append(
                    f"  - {r['tier_label']} → **{r['name']}**: **{_fmt_vnd(r['unit_price_vnd'])}** (~{r['duration_minutes']} phút)"
                )

    lines += [
        "",
        f"💰 **TỔNG GIÁ TIỀN SỬA CHỮA DỰ KIẾN ({vehicle_info})**: **{_fmt_vnd(total_est)}** (Khoảng giá: {_fmt_vnd(total_min)} – {_fmt_vnd(total_max)})",
    ]
    if overall_assessment:
        lines.append(f"📝 **Nhận định chuyên môn**: {overall_assessment}")
    else:
        lines.append(f"📝 **Tóm tắt**: {summary}")
    lines.append(f"⏱ Thời gian phân tích ONNX: {ms:.0f}ms")
    return "\n".join(lines)


class VehicleImageValidation(BaseModel):
    """Structured check whether an attached image actually shows a vehicle."""

    is_vehicle: bool = Field(
        ...,
        description="True if the image shows an automobile / car or exterior car parts (body panel, bumper, lamp, windshield, tire/wheel).",
    )
    detected_subject: str = Field(
        default="ảnh không phải ô tô",
        description="Short Vietnamese description of the main subject in the image.",
    )
    is_clear_enough: bool = Field(
        default=True,
        description="False if the image is severely blurry, pitch-dark, or impossible to inspect.",
    )
    reason_vi: str = Field(
        default="",
        description="Short Vietnamese explanation if the image is not a vehicle or too unclear.",
    )


async def validate_vehicle_image(
    image_url: Optional[str] = None,
    image_base64: Optional[str] = None,
    vision_llm: Any | None = None,
) -> VehicleImageValidation:
    """Use Gemini Vision to verify the image shows a car/vehicle part before reporting damage."""
    fallback = VehicleImageValidation(
        is_vehicle=True,
        detected_subject="xe ô tô",
        is_clear_enough=True,
        reason_vi="",
    )
    if not _is_valid_b64(image_base64) and not _is_valid_http_url(image_url):
        return VehicleImageValidation(
            is_vehicle=False,
            detected_subject="dữ liệu ảnh không hợp lệ",
            is_clear_enough=False,
            reason_vi="Dữ liệu ảnh đính kèm hoặc đường dẫn URL không hợp lệ.",
        )

    if vision_llm is None:
        has_gemini = bool(
            settings.gemini_api_key and settings.gemini_api_key.get_secret_value().strip()
        )
        has_openai = bool(
            settings.openai_api_key and settings.openai_api_key.get_secret_value().strip()
        )
        if not has_gemini and not has_openai:
            return fallback
        vision_llm = create_router_llm()

    if _is_valid_b64(image_base64):
        raw = (image_base64 or "").strip()
        img_data_url = raw if raw.startswith("data:") else f"data:image/jpeg;base64,{raw}"
    else:
        img_data_url = (image_url or "").strip()

    prompt = (
        "Hãy kiểm tra nhanh bức ảnh này để phục vụ giám định hư hỏng ô tô:\n"
        "1. `is_vehicle`: True nếu trong ảnh có ô tô hoặc bộ phận ngoại thất ô tô (thân xe, cản, cửa, đèn, kính, lốp/mâm xe). "
        "Trả False nếu là ảnh người, động vật, đồ vật khác, tài liệu, màn hình code, phong cảnh không có xe...\n"
        "2. `detected_subject`: Mô tả ngắn bằng tiếng Việt đối tượng chính trong ảnh (VD: 'con mèo', 'ảnh chụp màn hình', 'xe sedan màu trắng').\n"
        "3. `is_clear_enough`: False nếu ảnh quá mờ nhòe, tối đen hoàn toàn hoặc che khuất không thể quan sát bề mặt.\n"
        "4. `reason_vi`: Giải thích ngắn gọn bằng tiếng Việt nếu `is_vehicle=false` hoặc `is_clear_enough=false`."
    )

    try:
        structured = vision_llm.with_structured_output(VehicleImageValidation)
        msg = HumanMessage(
            content=[
                {"type": "text", "text": prompt},
                {"type": "image_url", "image_url": {"url": img_data_url}},
            ]
        )
        res = await asyncio.wait_for(structured.ainvoke([msg]), timeout=12.0)
        return res
    except Exception as exc:
        logger.warning("Vehicle image Vision validation skipped (%s), failing open", exc)
        return fallback


async def execute_damage_detection(
    http_client: httpx.AsyncClient,
    image_url: Optional[str] = None,
    image_base64: Optional[str] = None,
    vehicle_brand: Optional[str] = None,
    vehicle_segment: Optional[str] = None,
    auth_token: Optional[str] = None,
    skip_db_enrichment: bool = False,
) -> tuple[str, dict[str, Any] | None]:
    """Call damage-detection-service and return (formatted_text, raw_response_dict)."""
    base = settings.damage_service_url.rstrip("/")
    payload: dict[str, Any] = {}
    if _is_valid_b64(image_base64):
        clean_b64 = (image_base64 or "").strip()
        if "," in clean_b64 and clean_b64.startswith("data:"):
            clean_b64 = clean_b64.split(",", 1)[1].strip()
        payload["image_base64"] = clean_b64
    elif _is_valid_http_url(image_url):
        payload["image_url"] = (image_url or "").strip()
    else:
        msg = "File ảnh hoặc URL ảnh không hợp lệ. Vui lòng chọn file JPG/PNG/WEBP hoặc URL http(s) hợp lệ."
        return f"⚠️ {msg}", {"validation_status": "INVALID_IMAGE", "validation_message": msg}

    if vehicle_brand:
        payload["vehicle_brand"] = vehicle_brand.strip()
    if vehicle_segment:
        payload["vehicle_segment"] = vehicle_segment.strip()

    try:
        resp = await http_client.post(
            f"{base}/api/v1/detect",
            json=payload,
            timeout=60.0,
        )
        resp.raise_for_status()
    except httpx.HTTPStatusError as exc:
        detail = ""
        try:
            err_json = exc.response.json()
            detail = str(err_json.get("detail") or err_json.get("message") or "")
        except Exception:
            detail = exc.response.text[:200]
        if exc.response.status_code in (400, 415, 422):
            msg = detail or "File ảnh không hợp lệ hoặc bị hỏng, không thể giải mã."
            return f"⚠️ {msg}", {"validation_status": "INVALID_IMAGE", "validation_message": msg}
        raise

    data = resp.json()
    if not skip_db_enrichment:
        data = await enrich_damage_report_with_db_pricing(
            http_client,
            data,
            vehicle_brand=vehicle_brand,
            auth_token=auth_token,
        )
    formatted = format_damage_report_text(data)
    return formatted, data


async def merge_multi_image_damage_reports(
    http_client: httpx.AsyncClient,
    per_image_reports: list[tuple[int, dict[str, Any]]],
    vehicle_brand: Optional[str] = None,
    auth_token: Optional[str] = None,
) -> tuple[str, dict[str, Any]]:
    """Gộp kết quả phân tích từ nhiều ảnh xe thành 1 báo cáo tổng hợp kèm giá DB không trùng lặp."""
    if not per_image_reports:
        empty: dict[str, Any] = {
            "success": True,
            "num_detections": 0,
            "damages": [],
            "overall_severity": "none",
            "summary": "Không có ảnh hợp lệ để phân tích.",
            "image_count": 0,
            "image_results": [],
        }
        return format_damage_report_text(empty), empty

    first_report = per_image_reports[0][1]
    all_damages: list[dict[str, Any]] = []
    image_results: list[dict[str, Any]] = []
    overall_rank_map = {"none": 0, "low": 1, "medium": 2, "high": 3, "critical": 4}
    best_overall = "none"
    best_overall_rank = 0

    total_area_cm2 = 0.0
    total_mask_px = 0
    total_area_ratio = 0.0
    subtotal_vnd = 0
    combo_discount_vnd = 0
    total_est_vnd = 0
    total_min_vnd = 0
    total_max_vnd = 0
    total_ms = 0.0
    primary_annotated: str | None = None
    primary_w = int(first_report.get("image_width") or 0)
    primary_h = int(first_report.get("image_height") or 0)

    for img_idx, rep in per_image_reports:
        rep_damages = rep.get("damages") or []
        for d in rep_damages:
            tagged = dict(d)
            tagged["image_index"] = img_idx
            all_damages.append(tagged)

        sev = str(rep.get("overall_severity") or "none").lower()
        sev_rank = overall_rank_map.get(sev, 0)
        if sev_rank > best_overall_rank:
            best_overall_rank = sev_rank
            best_overall = sev

        if rep_damages and not primary_annotated and rep.get("annotated_image_base64"):
            primary_annotated = rep.get("annotated_image_base64")
            primary_w = int(rep.get("image_width") or primary_w)
            primary_h = int(rep.get("image_height") or primary_h)

        total_area_cm2 += float(rep.get("total_estimated_area_cm2") or 0.0)
        total_mask_px += int(rep.get("total_mask_area_px") or 0)
        total_area_ratio += float(rep.get("total_area_ratio") or 0.0)
        subtotal_vnd += int(rep.get("subtotal_cost_vnd") or rep.get("total_estimated_cost_vnd") or 0)
        combo_discount_vnd += int(rep.get("combo_discount_vnd") or 0)
        total_est_vnd += int(rep.get("total_estimated_cost_vnd") or 0)
        total_min_vnd += int(rep.get("total_min_cost_vnd") or 0)
        total_max_vnd += int(rep.get("total_max_cost_vnd") or 0)
        total_ms += float(rep.get("processing_time_ms") or 0.0)

        image_results.append({
            "image_index": img_idx,
            "num_detections": int(rep.get("num_detections") or len(rep_damages)),
            "overall_severity": sev,
            "annotated_image_base64": rep.get("annotated_image_base64"),
            "image_width": int(rep.get("image_width") or 0),
            "image_height": int(rep.get("image_height") or 0),
            "total_estimated_area_cm2": round(float(rep.get("total_estimated_area_cm2") or 0.0), 1),
            "total_estimated_cost_vnd": int(rep.get("total_estimated_cost_vnd") or 0),
            "summary": rep.get("summary") or "",
        })

    if not primary_annotated:
        primary_annotated = first_report.get("annotated_image_base64")

    n_imgs = len(per_image_reports)
    avg_area_ratio = total_area_ratio / n_imgs if n_imgs > 0 else 0.0
    vehicle_info = first_report.get("vehicle_info") or (vehicle_brand or "Xe phổ thông (Mặc định)")

    merged: dict[str, Any] = {
        "success": True,
        "validation_status": "OK" if all_damages else "NO_DAMAGE",
        "num_detections": len(all_damages),
        "damages": all_damages,
        "overall_severity": best_overall,
        "vehicle_info": vehicle_info,
        "vehicle_segment": first_report.get("vehicle_segment"),
        "segment_label_vi": first_report.get("segment_label_vi"),
        "price_multiplier": first_report.get("price_multiplier", 1.0),
        "total_area_ratio": round(avg_area_ratio, 4),
        "total_mask_area_px": total_mask_px,
        "total_estimated_area_cm2": round(total_area_cm2, 1),
        "subtotal_cost_vnd": subtotal_vnd,
        "combo_discount_vnd": combo_discount_vnd,
        "combo_discount_note": first_report.get("combo_discount_note", ""),
        "total_estimated_cost_vnd": total_est_vnd,
        "total_min_cost_vnd": total_min_vnd,
        "total_max_cost_vnd": total_max_vnd,
        "recommended_items": [],
        "overall_assessment": (
            f"Tổng hợp từ {n_imgs} góc chụp xe {vehicle_info}: phát hiện {len(all_damages)} vùng hư hỏng."
            if all_damages
            else f"Tổng hợp từ {n_imgs} góc chụp xe {vehicle_info}: không phát hiện hư hỏng ngoại thất rõ ràng."
        ),
        "summary": (
            f"[{vehicle_info}] Tổng hợp {n_imgs} ảnh: phát hiện {len(all_damages)} vùng hư hỏng (~{round(total_area_cm2, 1)} cm²)."
            if all_damages
            else f"[{vehicle_info}] Không phát hiện hư hỏng rõ ràng trên {n_imgs} ảnh."
        ),
        "image_width": primary_w,
        "image_height": primary_h,
        "processing_time_ms": round(total_ms, 1),
        "annotated_image_base64": primary_annotated,
        "image_count": n_imgs,
        "image_results": image_results,
    }

    merged = await enrich_damage_report_with_db_pricing(
        http_client,
        merged,
        vehicle_brand=vehicle_brand or vehicle_info,
        auth_token=auth_token,
    )
    return format_damage_report_text(merged), merged


def make_damage_analysis_tool(
    http_client: httpx.AsyncClient,
    attached_image_url: str | None = None,
    attached_image_base64: str | None = None,
    attached_vehicle_brand: str | None = None,
    attached_vehicle_segment: str | None = None,
    damage_capture: dict[str, Any] | None = None,
    auth_token: str | None = None,
):
    """Factory that closes over the shared HTTP client, attached image, vehicle info, and capture dict."""

    @tool(args_schema=AnalyzeVehicleDamageInput)
    async def analyze_vehicle_damage(
        image_url: Optional[str] = None,
        image_base64: Optional[str] = None,
        vehicle_brand: Optional[str] = None,
        vehicle_segment: Optional[str] = None,
    ) -> str:
        """Analyze a vehicle image to detect damage using AI vision (YOLOv8s-seg).

        Detects and segments 6 CarDD damage types:
        dent, scratch, crack, glass shatter, lamp broken, tire flat.

        Extracts exact damaged area in cm², %, and pixels, evaluates severity (low/medium/high),
        applies vehicle brand/segment pricing multipliers (Economy 0.85x, Standard 1.0x, SUV/MPV 1.3x, Luxury 2.2x),
        calculates multi-damage combo discounts, and recommends repair services/parts.
        """
        if damage_capture is not None and "formatted_text" in damage_capture:
            return damage_capture["formatted_text"]

        eff_b64 = attached_image_base64 if _is_valid_b64(attached_image_base64) else (
            image_base64 if _is_valid_b64(image_base64) else None
        )
        eff_url = attached_image_url if _is_valid_http_url(attached_image_url) else (
            image_url if _is_valid_http_url(image_url) else None
        )
        eff_brand = attached_vehicle_brand or vehicle_brand
        eff_seg = attached_vehicle_segment or vehicle_segment

        if not eff_b64 and not eff_url:
            return "Vui lòng đính kèm ảnh xe hoặc cung cấp đường dẫn URL ảnh hợp lệ để phân tích."

        try:
            formatted, data = await execute_damage_detection(
                http_client,
                image_url=eff_url,
                image_base64=eff_b64,
                vehicle_brand=eff_brand,
                vehicle_segment=eff_seg,
            )
            if damage_capture is not None and data is not None:
                if data.get("validation_status") != "INVALID_IMAGE":
                    damage_capture["report"] = data
                damage_capture["formatted_text"] = formatted
            return formatted

        except httpx.HTTPStatusError as exc:
            logger.error("analyze_vehicle_damage HTTP error: %s", exc)
            return f"Lỗi phân tích: HTTP {exc.response.status_code}"
        except Exception as exc:
            logger.exception("analyze_vehicle_damage failed")
            return f"Không thể phân tích ảnh: {exc}"

    return analyze_vehicle_damage
