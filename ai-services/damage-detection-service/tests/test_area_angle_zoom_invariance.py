"""Unit tests verifying camera-distance (zoom) & viewing-angle invariance for damage area & pricing."""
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
    _calibrate_scene_scale,
    _compute_class_severity_and_progress,
    _compute_overall_severity,
    _compute_physical_area_and_dims,
    _estimate_damage_cost_and_plan,
    _extract_mask_geometry,
)
from app.schemas import DamageRegion  # noqa: E402


def _make_flat_tire_mask(
    img_h: int,
    img_w: int,
    cx: int,
    cy: int,
    rx: int,
    ry: int,
    squash_ratio: float = 0.86,
) -> tuple[np.ndarray, list[float]]:
    """Create a realistic flat-tire mask (ellipse with squashed flat bottom contact patch)."""
    mask = np.zeros((img_h, img_w), dtype=np.uint8)
    cv2.ellipse(mask, (cx, cy), (rx, ry), 0, 0, 360, 255, -1)
    # Flatten bottom and add slight rubber bulge at ground contact
    cut_y = min(img_h - 1, int(round(cy + ry * squash_ratio)))
    mask[cut_y:, :] = 0
    bulge_h = max(4, int(round(ry * 0.14)))
    bulge_w = int(round(rx * 0.92))
    cv2.rectangle(
        mask,
        (max(0, cx - bulge_w), max(0, cut_y - bulge_h)),
        (min(img_w - 1, cx + bulge_w), cut_y - 1),
        255,
        -1,
    )
    bmask = mask > 0
    ys, xs = np.where(bmask)
    bbox = [
        float(xs.min()) / img_w,
        float(ys.min()) / img_h,
        float(xs.max()) / img_w,
        float(ys.max()) / img_h,
    ]
    return bmask, bbox


def test_flat_tire_angled_vs_closeup_area_and_price_invariance():
    """Same flat tire viewed from an oblique side angle (~10% of frame) vs close-up (~50% of frame)
    must yield nearly identical physical cm², identical severity, and nearly identical cost.
    """
    h, w = 667, 1000
    # Shot 1: Angled side view from ~1.6m (narrow foreshortened width, ~11% of frame)
    mask_angled, bbox_angled = _make_flat_tire_mask(h, w, cx=420, cy=480, rx=125, ry=210)
    ratio_angled = float(np.count_nonzero(mask_angled)) / (h * w)

    # Shot 2: Front-on close-up from ~0.55m (~50% of frame — ~4.5x more pixels!)
    mask_close, bbox_close = _make_flat_tire_mask(h, w, cx=480, cy=330, rx=340, ry=305)
    ratio_close = float(np.count_nonzero(mask_close)) / (h * w)

    assert ratio_close / ratio_angled > 3.8  # Raw pixel ratio differs by ~4x-5x

    g1 = _extract_mask_geometry(mask_angled, bbox_angled, (h, w))
    g2 = _extract_mask_geometry(mask_close, bbox_close, (h, w))

    area1, _ = _compute_physical_area_and_dims(
        ratio_angled, bbox_angled, class_name="tire flat", seg_key="standard",
        bmask=mask_angled, image_hw=(h, w), geom=g1,
    )
    area2, _ = _compute_physical_area_and_dims(
        ratio_close, bbox_close, class_name="tire flat", seg_key="standard",
        bmask=mask_close, image_hw=(h, w), geom=g2,
    )

    # Physical tire area must stay consistent (< 10% drift across 4.5x zoom & 55-deg angle change)
    rel_diff = abs(area1 - area2) / max(area1, area2)
    assert rel_diff < 0.10, f"Expected <10% area drift, got {area1} vs {area2} cm²"

    sev1, prog1 = _compute_class_severity_and_progress(
        "tire flat", area1, ratio_angled, seg_key="standard",
        tire_collapse_score=g1["tire_collapse_score"],
    )
    sev2, prog2 = _compute_class_severity_and_progress(
        "tire flat", area2, ratio_close, seg_key="standard",
        tire_collapse_score=g2["tire_collapse_score"],
    )
    assert sev1 == sev2 == "high"

    _, _, cost1, _, _, _, _ = _estimate_damage_cost_and_plan(
        "tire flat", ratio_angled, area1, sev1, price_multiplier=1.3,
        vehicle_display="Ford Ranger", progress_override=prog1, seg_key="suv_mpv",
    )
    _, _, cost2, _, _, _, _ = _estimate_damage_cost_and_plan(
        "tire flat", ratio_close, area2, sev2, price_multiplier=1.3,
        vehicle_display="Ford Ranger", progress_override=prog2, seg_key="suv_mpv",
    )
    assert abs(cost1 - cost2) <= 200_000


def test_lamp_and_glass_closeup_do_not_explode_beyond_component_bounds():
    """Close-up shot of a broken headlamp or shattered window must be zoom-damped to realistic cm²."""
    h, w = 800, 1000
    mask = np.zeros((h, w), dtype=bool)
    mask[100:700, 120:880] = True  # Huge 57% close-up mask
    bbox = [0.12, 0.125, 0.88, 0.875]
    area_ratio = float(np.count_nonzero(mask)) / (h * w)

    lamp_cm2, _ = _compute_physical_area_and_dims(
        area_ratio, bbox, class_name="lamp broken", seg_key="standard",
        bmask=mask, image_hw=(h, w),
    )
    # Standard headlamp physical envelope is 40x19 * 0.86 = 653.6 cm² (never 5,400 cm²!)
    assert 200.0 <= lamp_cm2 <= 660.0

    glass_cm2, _ = _compute_physical_area_and_dims(
        area_ratio, bbox, class_name="glass shatter", seg_key="standard",
        bmask=mask, image_hw=(h, w),
    )
    assert 350.0 <= glass_cm2 <= 3300.0


def test_dent_zoom_damping_and_overall_severity_no_false_critical():
    """Zooming 5x closer into a single dent should damp physical cm² growth and keep overall severity HIGH (not CRITICAL)."""
    h, w = 800, 1000
    # Medium shot (~3.5% of image)
    m_far = np.zeros((h, w), dtype=np.uint8)
    cv2.circle(m_far, (500, 400), 95, 255, -1)
    b_far = [0.405, 0.281, 0.595, 0.519]
    r_far = float(np.count_nonzero(m_far)) / (h * w)

    # Close-up shot (~31% of image — ~9x more pixels!)
    m_near = np.zeros((h, w), dtype=np.uint8)
    cv2.circle(m_near, (500, 400), 285, 255, -1)
    b_near = [0.215, 0.044, 0.785, 0.756]
    r_near = float(np.count_nonzero(m_near)) / (h * w)

    assert r_near / r_far > 8.5

    cm2_far, _ = _compute_physical_area_and_dims(
        r_far, b_far, class_name="dent", seg_key="standard",
        bmask=m_far > 0, image_hw=(h, w),
    )
    cm2_near, _ = _compute_physical_area_and_dims(
        r_near, b_near, class_name="dent", seg_key="standard",
        bmask=m_near > 0, image_hw=(h, w),
    )
    # 9x pixel increase is damped down to ~2.5x instead of 9x
    assert (cm2_near / cm2_far) < 3.2

    single_region = DamageRegion(
        class_name="dent",
        class_id=0,
        confidence=0.92,
        bbox=b_near,
        area_ratio=r_near,
        estimated_area_cm2=cm2_near,
        severity="high",
    )
    assert _compute_overall_severity([single_region]) == "high"


def test_diagonal_vs_horizontal_scratch_rotation_invariance():
    """A scratch of identical pixel length & width drawn horizontally vs 45° diagonally must report matching dimensions."""
    h, w = 800, 800
    m_horiz = np.zeros((h, w), dtype=np.uint8)
    cv2.line(m_horiz, (250, 400), (550, 400), 255, thickness=18)

    m_diag = np.zeros((h, w), dtype=np.uint8)
    # Same 300px length at 45 degrees: dx = dy = 300 / sqrt(2) ≈ 212
    cv2.line(m_diag, (294, 294), (506, 506), 255, thickness=18)

    def _bbox_of(m: np.ndarray) -> list[float]:
        ys, xs = np.where(m > 0)
        return [xs.min() / w, ys.min() / h, xs.max() / w, ys.max() / h]

    r_h = float(np.count_nonzero(m_horiz)) / (h * w)
    r_d = float(np.count_nonzero(m_diag)) / (h * w)
    cm2_h, dims_h = _compute_physical_area_and_dims(
        r_h, _bbox_of(m_horiz), class_name="scratch", seg_key="standard",
        bmask=m_horiz > 0, image_hw=(h, w),
    )
    cm2_d, dims_d = _compute_physical_area_and_dims(
        r_d, _bbox_of(m_diag), class_name="scratch", seg_key="standard",
        bmask=m_diag > 0, image_hw=(h, w),
    )
    assert abs(cm2_h - cm2_d) / max(cm2_h, cm2_d) < 0.22
    assert "×" in dims_h and "×" in dims_d


def test_scene_wheel_anchor_calibrates_nearby_dent():
    """When a wheel is present in the frame, nearby panel damages calibrate cm/px from the wheel diameter."""
    h, w = 800, 1200
    tire_mask, tire_bbox = _make_flat_tire_mask(h, w, cx=350, cy=520, rx=160, ry=160)
    geom_tire = _extract_mask_geometry(tire_mask, tire_bbox, (h, w))
    raw_items = [
        {"cname": "tire flat", "bbox_norm": tire_bbox, "geom": geom_tire},
    ]
    anchor = _calibrate_scene_scale(raw_items, (h, w), "standard")
    assert anchor is not None
    assert anchor["cm_per_px"] == pytest.approx(63.5 / geom_tire["mw_px"], rel=0.05)
