"""Synchronize AI damage pricing with live catalog & vehicle quotes from inventory-service."""
from __future__ import annotations

import logging
import time
from typing import Any
from urllib.parse import quote

import httpx

from app.config import get_settings
from app.models.yolo_onnx import (
    CLASS_LABELS_VI,
    _clamp,
    _compute_class_severity_and_progress,
    _round_vnd,
)
from app.schemas import DamageRegion, RecommendedItem

logger = logging.getLogger(__name__)

# Khớp ánh xạ dịch vụ phân bậc với frontend (`frontend/src/utils/damagePricing.ts`)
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

MODEL_NORMALIZE: dict[str, str] = {
    "CX5": "CX-5",
    "CX-5": "CX-5",
    "CX8": "CX-8",
    "CX-8": "CX-8",
    "CRV": "CR-V",
    "CR-V": "CR-V",
    "HRV": "HR-V",
    "HR-V": "HR-V",
    "MAZDA3": "MAZDA 3",
    "MAZDA 3": "MAZDA 3",
    "MAZDA2": "MAZDA 2",
    "MAZDA 2": "MAZDA 2",
    "MAZDA6": "MAZDA 6",
    "MAZDA 6": "MAZDA 6",
    "SANTAFE": "SANTA FE",
    "SANTA FE": "SANTA FE",
    "COROLLACROSS": "COROLLA CROSS",
    "COROLLA CROSS": "COROLLA CROSS",
    "VF5": "VF 5",
    "VF 5": "VF 5",
    "VF8": "VF 8",
    "VF 8": "VF 8",
    "VF9": "VF 9",
    "VF 9": "VF 9",
    "VFE34": "VF E34",
    "VF E34": "VF E34",
    "C200": "C200",
    "E200": "E200",
    "GLC300": "GLC 300",
    "GLC 300": "GLC 300",
}

MULTI_WORD_BRANDS = ("MERCEDES BENZ", "MERCEDES-BENZ", "LAND ROVER", "ASTON MARTIN")

_CATALOG_TTL_SEC = 60.0
_catalog_cache: dict[str, Any] = {"ts": 0.0, "by_code": {}}


def parse_brand_model(vehicle_brand: str | None) -> tuple[str | None, str | None]:
    raw = " ".join((vehicle_brand or "").strip().split())
    if not raw:
        return None, None
    upper = raw.upper()
    for mb in MULTI_WORD_BRANDS:
        if upper == mb or upper.startswith(mb + " "):
            brand = "MERCEDES" if "MERCEDES" in mb else mb
            rest = upper[len(mb) :].strip()
            model = MODEL_NORMALIZE.get(rest, rest) if rest else None
            return brand, model
    parts = raw.split(" ")
    brand = parts[0].upper() if parts else None
    rest = " ".join(parts[1:]).strip().upper()
    model = MODEL_NORMALIZE.get(rest, rest) if rest else None
    return brand, model


async def _get_services_by_code(client: httpx.AsyncClient, base_url: str) -> dict[str, dict[str, Any]]:
    now = time.monotonic()
    if _catalog_cache["by_code"] and (now - _catalog_cache["ts"]) < _CATALOG_TTL_SEC:
        return _catalog_cache["by_code"]

    resp = await client.get(f"{base_url}/api/services", params={"isActive": "true", "size": 200})
    resp.raise_for_status()
    payload = resp.json()
    items = payload.get("items") or payload.get("content") or (payload if isinstance(payload, list) else [])
    by_code: dict[str, dict[str, Any]] = {}
    for svc in items:
        code = (svc.get("code") or "").strip().upper()
        if code:
            by_code[code] = svc
    if by_code:
        _catalog_cache["ts"] = now
        _catalog_cache["by_code"] = by_code
    return by_code


def _pick_service_for_region(
    by_code: dict[str, dict[str, Any]],
    class_name: str,
    severity: str,
) -> dict[str, Any] | None:
    cname = (class_name or "").strip().lower()
    sev = (severity or "medium").strip().lower()
    mapping = DAMAGE_CLASS_TO_SERVICE_CODES.get(cname)
    if not mapping:
        return None
    candidates = mapping.get(sev) or mapping.get("default") or []
    for code in candidates:
        svc = by_code.get(code.upper())
        if svc is not None:
            return svc
    return None


def apply_db_quotes_to_damages(
    damages: list[DamageRegion],
    service_quotes_by_index: dict[int, dict[str, Any]],
    *,
    seg_key: str = "standard",
    vehicle_display: str = "Xe phổ thông",
) -> tuple[list[DamageRegion], list[RecommendedItem], int]:
    """Neo giá từng vùng hư hỏng vào đơn giá thực tế từ `inventory-service` (theo dịch vụ & dòng xe),
    có điều chỉnh mượt theo tiến độ diện tích/mức độ trong biên độ ±15% quanh giá niêm yết DB.
    """
    updated: list[DamageRegion] = []
    rec_by_service_id: dict[str, RecommendedItem] = {}

    for idx, region in enumerate(damages):
        q = service_quotes_by_index.get(idx)
        if not q or not q.get("unit_price") or q["unit_price"] <= 0:
            updated.append(region)
            continue

        unit_price = float(q["unit_price"])
        svc_id = str(q["service_id"])
        svc_code = str(q.get("code") or "")
        svc_name = str(q.get("name") or "")
        svc_cat = str(q.get("category") or "Sửa chữa")
        duration_min = int(q.get("duration_minutes") or 60)
        pricing_source = str(q.get("pricing_source") or "BASE")

        _, progress = _compute_class_severity_and_progress(
            region.class_name,
            region.estimated_area_cm2,
            region.area_ratio,
            seg_key=seg_key,
        )
        # Biên độ điều chỉnh theo diện tích quanh đơn giá phân bậc trong DB: 0.90x → 1.15x
        area_factor = _clamp(0.90 + 0.25 * progress, 0.90, 1.15)
        est_cost = max(50_000, _round_vnd(unit_price * area_factor, 50_000))
        min_cost = min(est_cost, max(50_000, _round_vnd(unit_price * 0.85, 50_000)))
        max_cost = max(est_cost, _round_vnd(unit_price * 1.20, 50_000))

        price_fmt = f"{int(round(unit_price)):,.0f}".replace(",", ".")
        source_label = (
            f"Giá niêm yết cho {vehicle_display}"
            if pricing_source == "EXACT"
            else "Giá niêm yết theo hãng xe"
            if pricing_source == "BRAND"
            else "Giá dịch vụ tại xưởng"
        )

        note = f"Tham khảo theo bảng giá xưởng: {svc_name} ({price_fmt}đ · {source_label})"

        updated.append(
            region.model_copy(
                update={
                    "base_cost_vnd": int(round(unit_price)),
                    "estimated_cost_vnd": est_cost,
                    "min_cost_vnd": min_cost,
                    "max_cost_vnd": max_cost,
                    "unit_price_note": note,
                    "db_service_code": svc_code or None,
                }
            )
        )

        if svc_id not in rec_by_service_id:
            label_vi = CLASS_LABELS_VI.get(region.class_name, region.class_name)
            rec_by_service_id[svc_id] = RecommendedItem(
                id=svc_id,
                service_id=svc_id,
                code=svc_code or None,
                name=svc_name,
                item_type="service",
                category=svc_cat,
                estimated_price_vnd=int(round(unit_price)),
                duration_minutes=duration_min,
                pricing_source=pricing_source,
                damage_class=region.class_name,
                link=f"/services?keyword={quote(svc_code or svc_name)}",
                reason=f"Khắc phục {label_vi} · {source_label}",
            )

    recommended = list(rec_by_service_id.values())
    db_ref_total = sum(it.estimated_price_vnd for it in recommended)
    return updated, recommended, db_ref_total


async def sync_damages_with_inventory_db(
    damages: list[DamageRegion],
    vehicle_brand: str | None,
    *,
    seg_key: str = "standard",
    vehicle_display: str = "Xe phổ thông",
) -> tuple[list[DamageRegion], list[RecommendedItem] | None, int, bool]:
    """Truy vấn `inventory-service` để đồng bộ đơn giá DB cho các vùng hư hỏng đã phát hiện.
    Trả về `(damages, recommended_items_or_none, db_reference_total_vnd, db_pricing_applied)`.
    Nếu `inventory-service` không kết nối được, trả về nguyên `damages` và `db_pricing_applied=False`.
    """
    if not damages:
        return damages, None, 0, False

    settings = get_settings()
    base_url = (settings.inventory_service_url or "").strip().rstrip("/")
    if not base_url:
        return damages, None, 0, False

    brand, model = parse_brand_model(vehicle_brand)

    try:
        async with httpx.AsyncClient(timeout=settings.inventory_timeout_sec) as client:
            by_code = await _get_services_by_code(client, base_url)
            if not by_code:
                return damages, None, 0, False

            matched_svcs: dict[int, dict[str, Any]] = {}
            unique_svc_ids: dict[str, dict[str, Any]] = {}
            for idx, region in enumerate(damages):
                svc = _pick_service_for_region(by_code, region.class_name, region.severity)
                if svc and svc.get("id"):
                    matched_svcs[idx] = svc
                    unique_svc_ids[str(svc["id"])] = svc

            if not unique_svc_ids:
                return damages, None, 0, False

            quote_cache: dict[str, dict[str, Any]] = {}
            params: dict[str, str] = {}
            if brand:
                params["brand"] = brand
            if model:
                params["model"] = model

            for sid, svc in unique_svc_ids.items():
                unit_price = float(svc.get("baseLaborPrice") or svc.get("base_labor_price") or 0)
                duration_min = int(svc.get("duration_minutes") or svc.get("durationMinutes") or 60)
                pricing_source = "BASE"
                try:
                    q_resp = await client.get(f"{base_url}/api/services/{sid}/quote", params=params)
                    if q_resp.status_code == 200:
                        q_data = q_resp.json()
                        if q_data.get("unitPrice") is not None:
                            unit_price = float(q_data["unitPrice"])
                        if q_data.get("durationMinutes") is not None:
                            duration_min = int(q_data["durationMinutes"])
                        pricing_source = str(q_data.get("pricingSource") or "BASE")
                except Exception:
                    pass
                quote_cache[sid] = {
                    "service_id": sid,
                    "code": svc.get("code") or "",
                    "name": svc.get("name") or "",
                    "category": svc.get("categoryName") or svc.get("category_name") or "Sửa chữa",
                    "unit_price": unit_price,
                    "duration_minutes": duration_min,
                    "pricing_source": pricing_source,
                }

            quotes_by_idx = {
                idx: quote_cache[str(svc["id"])]
                for idx, svc in matched_svcs.items()
                if str(svc["id"]) in quote_cache
            }
            if not quotes_by_idx:
                return damages, None, 0, False

            synced_damages, recommended, db_ref_total = apply_db_quotes_to_damages(
                damages,
                quotes_by_idx,
                seg_key=seg_key,
                vehicle_display=vehicle_display,
            )
            return synced_damages, recommended, db_ref_total, True
    except Exception as exc:
        logger.debug("Skipping inventory-service DB pricing sync (fallback to AI rules): %s", exc)
        return damages, None, 0, False
