"""Unit tests for area/pricing consistency fixes:
1. Tire flat excluded from body-surface cm² total + symmetric combo discount on min/est/max.
2. Vietnamese license plate physical scale calibration.
3. Cross-image duplicate angle detection warnings.
4. Synchronization of AI region costs with inventory-service DB quotes.
"""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

DAMAGE_SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(DAMAGE_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(DAMAGE_SERVICE_DIR))

cv2 = pytest.importorskip("cv2")
np = pytest.importorskip("numpy")

from app.models.yolo_onnx import (  # noqa: E402
    _detect_vn_license_plate_scale,
    build_detection_summary_and_totals,
    detect_possible_cross_image_duplicates,
)
from app.pricing_sync import apply_db_quotes_to_damages  # noqa: E402
from app.schemas import DamageRegion  # noqa: E402


def test_tire_flat_excluded_from_body_area_and_combo_discount_symmetric():
    dent = DamageRegion(
        class_name="dent",
        class_label_vi="Móp méo thân vỏ (Dent)",
        class_id=0,
        confidence=0.9,
        bbox=[0.2, 0.2, 0.4, 0.4],
        area_ratio=0.04,
        mask_area_px=12000,
        estimated_area_cm2=220.0,
        severity="medium",
        base_cost_vnd=2_000_000,
        estimated_cost_vnd=2_000_000,
        min_cost_vnd=1_500_000,
        max_cost_vnd=3_000_000,
    )
    tire = DamageRegion(
        class_name="tire flat",
        class_label_vi="Xẹp lốp / Hư hỏng lốp (Tire Flat)",
        class_id=5,
        confidence=0.92,
        bbox=[0.5, 0.5, 0.8, 0.9],
        area_ratio=0.12,
        mask_area_px=35000,
        estimated_area_cm2=1650.0,
        severity="high",
        base_cost_vnd=3_000_000,
        estimated_cost_vnd=3_000_000,
        min_cost_vnd=2_200_000,
        max_cost_vnd=4_800_000,
    )

    totals = build_detection_summary_and_totals([dent, tire], "high", vehicle_brand="Toyota Vios")
    # Tire area (1650 cm²) must NOT be added into body surface cm²
    assert totals["total_estimated_area_cm2"] == 220.0
    # No combo discount — exact sum of min, est, and max
    assert totals["combo_discount_vnd"] == 0
    assert totals["total_estimated_cost_vnd"] == dent.estimated_cost_vnd + tire.estimated_cost_vnd
    assert totals["total_min_cost_vnd"] == dent.min_cost_vnd + tire.min_cost_vnd
    assert totals["total_max_cost_vnd"] == dent.max_cost_vnd + tire.max_cost_vnd


def test_vn_license_plate_scale_calibration():
    """Draw a synthetic Vietnamese long license plate (52x11 cm -> 260x55 px => 0.2 cm/px)."""
    img = np.full((600, 900, 3), 65, dtype=np.uint8)
    # White plate rectangle: 260x55 px (aspect 4.73, matching 52x11 cm)
    cv2.rectangle(img, (320, 360), (580, 415), (242, 242, 242), -1)
    cv2.rectangle(img, (320, 360), (580, 415), (30, 30, 30), 2)
    cv2.putText(img, "30H-123.45", (332, 400), cv2.FONT_HERSHEY_SIMPLEX, 1.15, (15, 15, 15), 3)

    cal = _detect_vn_license_plate_scale(img)
    assert cal is not None
    assert cal["source"] == "license_plate"
    # True scale is 52.0 / 260.0 = 0.20 cm/px
    assert 0.17 <= cal["cm_per_px"] <= 0.23


def test_cross_image_duplicate_angle_warning():
    d1 = DamageRegion(
        class_name="dent",
        class_label_vi="Móp méo thân vỏ (Dent)",
        class_id=0,
        confidence=0.88,
        bbox=[0.2, 0.2, 0.4, 0.4],
        area_ratio=0.04,
        estimated_area_cm2=210.0,
        severity="medium",
        image_index=1,
    )
    d2 = DamageRegion(
        class_name="dent",
        class_label_vi="Móp méo thân vỏ (Dent)",
        class_id=0,
        confidence=0.85,
        bbox=[0.3, 0.2, 0.5, 0.4],
        area_ratio=0.045,
        estimated_area_cm2=235.0,
        severity="medium",
        image_index=2,
    )
    d3 = DamageRegion(
        class_name="scratch",
        class_label_vi="Trầy xước sơn (Scratch)",
        class_id=1,
        confidence=0.80,
        bbox=[0.1, 0.1, 0.2, 0.2],
        area_ratio=0.01,
        estimated_area_cm2=60.0,
        severity="low",
        image_index=2,
    )
    warnings = detect_possible_cross_image_duplicates([d1, d2, d3])
    assert len(warnings) == 1
    assert "Ảnh #1" in warnings[0] and "Ảnh #2" in warnings[0]


def test_db_quote_sync_aligns_region_price_and_recommended_items():
    dent = DamageRegion(
        class_name="dent",
        class_label_vi="Móp méo thân vỏ (Dent)",
        class_id=0,
        confidence=0.91,
        bbox=[0.2, 0.2, 0.4, 0.4],
        area_ratio=0.04,
        estimated_area_cm2=250.0,
        severity="medium",
        base_cost_vnd=1_800_000,
        estimated_cost_vnd=1_800_000,
        min_cost_vnd=1_400_000,
        max_cost_vnd=2_800_000,
    )
    quotes = {
        0: {
            "service_id": "11111111-1111-4111-8111-111111111111",
            "code": "GO_MOP_THAN_VO",
            "name": "Gò móp thân vỏ",
            "category": "Sơn & thân vỏ",
            "unit_price": 2_400_000,
            "duration_minutes": 180,
            "pricing_source": "EXACT",
        }
    }
    synced, recs, ref_total = apply_db_quotes_to_damages(
        [dent], quotes, seg_key="standard", vehicle_display="Toyota Vios"
    )
    assert len(synced) == 1
    assert synced[0].db_service_code == "GO_MOP_THAN_VO"
    assert synced[0].base_cost_vnd == 2_400_000
    assert 2_000_000 <= synced[0].estimated_cost_vnd <= 2_800_000
    assert "Tham khảo theo bảng giá xưởng" in synced[0].unit_price_note
    assert len(recs) == 1
    assert recs[0].service_id == "11111111-1111-4111-8111-111111111111"
    assert ref_total == 2_400_000
