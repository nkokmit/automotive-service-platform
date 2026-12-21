"""YOLOv8s-seg ONNX Runtime inference engine with true pixel/cm2 segmentation & vehicle-aware pricing."""
from __future__ import annotations
import ast
import base64
import logging
import math
from pathlib import Path
from typing import Any

import cv2
import numpy as np
import onnxruntime as ort

from app.config import get_settings
from app.schemas import DamageRegion, RecommendedItem

logger = logging.getLogger(__name__)
settings = get_settings()

# Khung hình tham chiếu gốc ở khoảng cách tiêu chuẩn (~1.2 - 1.5m): 120cm × 80cm = 9.600 cm²
REFERENCE_FRAME_WIDTH_CM = 120.0
REFERENCE_FRAME_HEIGHT_CM = 80.0
REFERENCE_FRAME_AREA_CM2 = REFERENCE_FRAME_WIDTH_CM * REFERENCE_FRAME_HEIGHT_CM  # 9600 cm²

# ── Tham số vật lý thực tế của linh kiện xe để chuẩn hóa bất biến góc chụp & khoảng cách (zoom) ──
# Đường kính ngoài tiêu chuẩn của lốp xe (cm) theo phân khúc xe
TIRE_OUTER_DIAMETER_CM: dict[str, float] = {
    "economy": 58.0,   # 14-15 inch (Morning, i10, VF3)
    "standard": 63.5,  # 15-16 inch (Vios, City, Mazda 3)
    "luxury": 67.5,    # 18-19 inch (Mercedes C/E, BMW 3/5)
    "suv_mpv": 72.5,   # 17-20 inch SUV/Bán tải (CX-5, Fortuner, Ranger, VF8)
}
# Tỷ lệ diện tích bề mặt hông lốp cao su thực tế trên tổng hình tròn bánh xe (trừ phần mâm la-zăng giữa)
TIRE_RUBBER_SURFACE_RATIO = 0.70

# Kích thước bao tham chiếu của 1 cụm đèn pha / đèn hậu (rộng × cao cm) theo phân khúc
LAMP_REF_DIMS_CM: dict[str, tuple[float, float]] = {
    "economy": (34.0, 16.0),
    "standard": (40.0, 19.0),
    "luxury": (44.0, 20.0),
    "suv_mpv": (46.0, 22.0),
}

# Giới hạn diện tích tối đa thực tế (cm²) cho 1 vùng vỡ kính & hệ số kích thước thân vỏ theo phân khúc
GLASS_MAX_ZONE_CM2: dict[str, float] = {
    "economy": 2800.0,
    "standard": 3300.0,
    "luxury": 3600.0,
    "suv_mpv": 4000.0,
}
PANEL_BODY_SCALE: dict[str, float] = {
    "economy": 0.90,
    "standard": 1.00,
    "luxury": 1.06,
    "suv_mpv": 1.14,
}

# Bảng màu BGR trực quan cho từng loại hư hỏng trên xe
CLASS_COLORS_BGR: dict[str, tuple[int, int, int]] = {
    "dent": (0, 165, 255),          # Cam (Vết móp)
    "scratch": (0, 255, 255),       # Vàng (Vết xước)
    "crack": (255, 0, 255),         # Tím hồng (Vết nứt)
    "glass shatter": (255, 255, 0), # Xanh lơ (Vỡ kính)
    "lamp broken": (255, 100, 50),  # Xanh dương sáng (Vỡ đèn)
    "tire flat": (40, 40, 255),     # Đỏ (Xẹp lốp)
}

CLASS_LABELS_VI: dict[str, str] = {
    "dent": "Móp méo thân vỏ (Dent)",
    "scratch": "Trầy xước sơn (Scratch)",
    "crack": "Nứt vỡ thân vỏ / cản (Crack)",
    "glass shatter": "Nứt / Vỡ kính xe (Glass Shatter)",
    "lamp broken": "Vỡ / Hư hỏng cụm đèn (Lamp Broken)",
    "tire flat": "Xẹp lốp / Hư hỏng lốp (Tire Flat)",
}

# ── Cấu hình Phân khúc dòng xe & Hệ số nhân đơn giá vật tư / phụ tùng ──────────
VEHICLE_SEGMENTS: dict[str, tuple[str, float]] = {
    "economy": ("Xe cỡ nhỏ Hạng A (Hệ số 0.85x)", 0.85),
    "standard": ("Sedan / Hatchback phổ thông Hạng B–C (Hệ số 1.0x)", 1.00),
    "suv_mpv": ("SUV / CUV / Bán tải & Sedan Hạng D (Hệ số 1.3x)", 1.30),
    "luxury": ("Xe sang / Cao cấp (Hệ số 2.2x)", 2.20),
}

# Từ khóa nhận diện dòng xe sang phân khúc tương ứng
SEGMENT_KEYWORDS: list[tuple[str, str, str]] = [
    # Luxury (2.2x)
    ("mercedes", "luxury", "Mercedes-Benz"),
    ("mec", "luxury", "Mercedes-Benz"),
    ("c200", "luxury", "Mercedes C200"),
    ("c300", "luxury", "Mercedes C300"),
    ("e200", "luxury", "Mercedes E200"),
    ("e300", "luxury", "Mercedes E300"),
    ("glc", "luxury", "Mercedes GLC"),
    ("gle", "luxury", "Mercedes GLE"),
    ("gls", "luxury", "Mercedes GLS"),
    ("s450", "luxury", "Mercedes S450"),
    ("maybach", "luxury", "Mercedes-Maybach"),
    ("bmw", "luxury", "BMW"),
    ("320i", "luxury", "BMW 320i"),
    ("330i", "luxury", "BMW 330i"),
    ("520i", "luxury", "BMW 520i"),
    ("530i", "luxury", "BMW 530i"),
    ("730li", "luxury", "BMW 730Li"),
    ("x3", "luxury", "BMW X3"),
    ("x5", "luxury", "BMW X5"),
    ("x7", "luxury", "BMW X7"),
    ("audi", "luxury", "Audi"),
    ("lexus", "luxury", "Lexus"),
    ("rx350", "luxury", "Lexus RX350"),
    ("es250", "luxury", "Lexus ES250"),
    ("lx570", "luxury", "Lexus LX570"),
    ("lx600", "luxury", "Lexus LX600"),
    ("porsche", "luxury", "Porsche"),
    ("macan", "luxury", "Porsche Macan"),
    ("cayenne", "luxury", "Porsche Cayenne"),
    ("panamera", "luxury", "Porsche Panamera"),
    ("volvo", "luxury", "Volvo"),
    ("xc60", "luxury", "Volvo XC60"),
    ("xc90", "luxury", "Volvo XC90"),
    ("range rover", "luxury", "Range Rover"),
    ("land rover", "luxury", "Land Rover"),
    ("defender", "luxury", "Land Rover Defender"),
    ("mini cooper", "luxury", "Mini Cooper"),
    # Economy / Hạng A (0.85x)
    ("morning", "economy", "Kia Morning"),
    ("grand i10", "economy", "Hyundai Grand i10"),
    ("i10", "economy", "Hyundai Grand i10"),
    ("fadil", "economy", "VinFast Fadil"),
    ("vf3", "economy", "VinFast VF3"),
    ("vf 3", "economy", "VinFast VF3"),
    ("vf5", "economy", "VinFast VF5"),
    ("vf 5", "economy", "VinFast VF5"),
    ("wigo", "economy", "Toyota Wigo"),
    ("brio", "economy", "Honda Brio"),
    ("celerio", "economy", "Suzuki Celerio"),
    ("attrage", "economy", "Mitsubishi Attrage"),
    ("soluto", "economy", "Kia Soluto"),
    # SUV / CUV / MPV lớn / Bán tải / D-Sedan (1.3x)
    ("cx-5", "suv_mpv", "Mazda CX-5"),
    ("cx5", "suv_mpv", "Mazda CX-5"),
    ("cx-8", "suv_mpv", "Mazda CX-8"),
    ("cx8", "suv_mpv", "Mazda CX-8"),
    ("cx-30", "suv_mpv", "Mazda CX-30"),
    ("cr-v", "suv_mpv", "Honda CR-V"),
    ("crv", "suv_mpv", "Honda CR-V"),
    ("hr-v", "suv_mpv", "Honda HR-V"),
    ("hrv", "suv_mpv", "Honda HR-V"),
    ("accord", "suv_mpv", "Honda Accord"),
    ("camry", "suv_mpv", "Toyota Camry"),
    ("corolla cross", "suv_mpv", "Toyota Corolla Cross"),
    ("yaris cross", "suv_mpv", "Toyota Yaris Cross"),
    ("fortuner", "suv_mpv", "Toyota Fortuner"),
    ("innova", "suv_mpv", "Toyota Innova Cross"),
    ("veloz", "suv_mpv", "Toyota Veloz Cross"),
    ("hilux", "suv_mpv", "Toyota Hilux"),
    ("land cruiser", "suv_mpv", "Toyota Land Cruiser"),
    ("tucson", "suv_mpv", "Hyundai Tucson"),
    ("santafe", "suv_mpv", "Hyundai SantaFe"),
    ("santa fe", "suv_mpv", "Hyundai SantaFe"),
    ("creta", "suv_mpv", "Hyundai Creta"),
    ("palisade", "suv_mpv", "Hyundai Palisade"),
    ("custin", "suv_mpv", "Hyundai Custin"),
    ("sorento", "suv_mpv", "Kia Sorento"),
    ("sportage", "suv_mpv", "Kia Sportage"),
    ("seltos", "suv_mpv", "Kia Seltos"),
    ("carnival", "suv_mpv", "Kia Carnival"),
    ("ranger", "suv_mpv", "Ford Ranger"),
    ("everest", "suv_mpv", "Ford Everest"),
    ("territory", "suv_mpv", "Ford Territory"),
    ("explorer", "suv_mpv", "Ford Explorer"),
    ("vf8", "suv_mpv", "VinFast VF8"),
    ("vf 8", "suv_mpv", "VinFast VF8"),
    ("vf9", "suv_mpv", "VinFast VF9"),
    ("vf 9", "suv_mpv", "VinFast VF9"),
    ("vf7", "suv_mpv", "VinFast VF7"),
    ("vf 7", "suv_mpv", "VinFast VF7"),
    ("vf6", "suv_mpv", "VinFast VF6"),
    ("vf 6", "suv_mpv", "VinFast VF6"),
    ("lux a", "suv_mpv", "VinFast Lux A2.0"),
    ("lux sa", "suv_mpv", "VinFast Lux SA2.0"),
    ("outlander", "suv_mpv", "Mitsubishi Outlander"),
    ("pajero", "suv_mpv", "Mitsubishi Pajero Sport"),
    ("xforce", "suv_mpv", "Mitsubishi Xforce"),
    ("triton", "suv_mpv", "Mitsubishi Triton"),
    ("forester", "suv_mpv", "Subaru Forester"),
    ("peugeot", "suv_mpv", "Peugeot 3008/5008"),
    # Standard Hạng B/C (1.0x)
    ("vios", "standard", "Toyota Vios"),
    ("altis", "standard", "Toyota Corolla Altis"),
    ("yaris", "standard", "Toyota Yaris"),
    ("city", "standard", "Honda City"),
    ("civic", "standard", "Honda Civic"),
    ("accent", "standard", "Hyundai Accent"),
    ("elantra", "standard", "Hyundai Elantra"),
    ("mazda 3", "standard", "Mazda 3"),
    ("mazda3", "standard", "Mazda 3"),
    ("mazda 2", "standard", "Mazda 2"),
    ("mazda2", "standard", "Mazda 2"),
    ("k3", "standard", "Kia K3"),
    ("cerato", "standard", "Kia Cerato"),
    ("xpander", "standard", "Mitsubishi Xpander"),
    ("xl7", "standard", "Suzuki XL7"),
    ("ertiga", "standard", "Suzuki Ertiga"),
    ("mg5", "standard", "MG5"),
    ("almera", "standard", "Nissan Almera"),
    ("toyota", "standard", "Toyota (Phổ thông)"),
    ("honda", "standard", "Honda (Phổ thông)"),
    ("hyundai", "standard", "Hyundai (Phổ thông)"),
    ("mazda", "standard", "Mazda (Phổ thông)"),
    ("kia", "standard", "Kia (Phổ thông)"),
    ("mitsubishi", "standard", "Mitsubishi (Phổ thông)"),
    ("ford", "suv_mpv", "Ford (SUV / Bán tải)"),
    ("vinfast", "suv_mpv", "VinFast"),
]


def resolve_vehicle_segment(
    vehicle_brand: str | None = None,
    vehicle_segment: str | None = None,
) -> tuple[str, str, str, float]:
    """Xác định tên xe hiển thị, mã phân khúc, nhãn phân khúc tiếng Việt và hệ số nhân giá."""
    if vehicle_segment and vehicle_segment.strip().lower() in VEHICLE_SEGMENTS:
        seg_key = vehicle_segment.strip().lower()
        seg_label, mult = VEHICLE_SEGMENTS[seg_key]
        display = (vehicle_brand or "").strip() or seg_label.split(" (")[0]
        return display, seg_key, seg_label, mult

    if vehicle_brand and vehicle_brand.strip():
        raw = vehicle_brand.strip()
        lower = raw.lower()
        for kw, seg_key, canonical_name in SEGMENT_KEYWORDS:
            if kw in lower:
                seg_label, mult = VEHICLE_SEGMENTS[seg_key]
                display_name = raw if len(raw) <= 35 else canonical_name
                return display_name, seg_key, seg_label, mult
        # Nếu nhập tên hãng/xe khác chưa có trong từ điển, mặc định phân khúc tiêu chuẩn 1.0x
        seg_label, mult = VEHICLE_SEGMENTS["standard"]
        return raw, "standard", seg_label, mult

    seg_label, mult = VEHICLE_SEGMENTS["standard"]
    return "Xe phổ thông (Mặc định)", "standard", seg_label, mult


# Bảng định mức chi phí sửa chữa cơ sở (VNĐ) theo từng loại hư hỏng và mức độ diện tích (cho xe chuẩn 1.0x)
DAMAGE_PRICING_RULES: dict[str, dict[str, tuple[int, int, str]]] = {
    "scratch": {
        "low": (
            350_000,
            800_000,
            "Trầy xước bề mặt diện tích nhỏ: Đánh bóng xóa xước 3 bước hoặc chấm dặm sơn cục bộ.",
        ),
        "medium": (
            800_000,
            1_800_000,
            "Trầy xước phạm vào lớp sơn lót diện tích vừa: Xử lý bề mặt, bả matit mỏng và sơn dặm 1 phần chi tiết.",
        ),
        "high": (
            1_800_000,
            4_200_000,
            "Trầy xước sâu trên diện tích rộng: Xả nhám, sơn lót chống gỉ và sơn lại toàn bộ chi tiết thân vỏ.",
        ),
    },
    "dent": {
        "low": (
            500_000,
            1_200_000,
            "Móp nhẹ diện tích nhỏ: Nắn hút vết lõm không sơn (PDR) hoặc gò nhẹ phục hồi.",
        ),
        "medium": (
            1_200_000,
            2_800_000,
            "Móp méo diện tích trung bình: Gò nắn phục hồi phom thân vỏ kết hợp bả matit và sơn lại chi tiết.",
        ),
        "high": (
            2_800_000,
            6_500_000,
            "Móp biến dạng diện tích lớn: Gò nắn khung vỏ chuyên sâu bằng máy rút tôn, làm đồng và sơn nguyên mảng.",
        ),
    },
    "crack": {
        "low": (
            600_000,
            1_400_000,
            "Vết nứt nhỏ: Hàn nhiệt gia cố khe nứt, xử lý phẳng bề mặt và sơn dặm vùng hư hỏng.",
        ),
        "medium": (
            1_400_000,
            3_200_000,
            "Nứt vỡ diện tích vừa: Hàn phục hồi kết cấu nhựa/kim loại, gia cố lưới thép và sơn lại toàn bộ chi tiết.",
        ),
        "high": (
            3_200_000,
            7_500_000,
            "Nứt vỡ nghiêm trọng trên diện rộng: Khuyến nghị thay mới cản/ốp thân vỏ chính hãng và sơn đồng bộ.",
        ),
    },
    "glass shatter": {
        "low": (
            500_000,
            1_500_000,
            "Rạn/nứt kính cục bộ: Bơm keo resin chuyên dụng ép chân không phục hồi kính và đánh bóng.",
        ),
        "medium": (
            2_500_000,
            5_500_000,
            "Vỡ kính diện tích trung bình: Thay mới mặt kính (kính sườn/kính hậu/kính chắn gió) kèm keo tiêu chuẩn.",
        ),
        "high": (
            4_500_000,
            10_500_000,
            "Vỡ kính diện rộng nghiêm trọng: Thay mới toàn bộ kính an toàn nhiều lớp chính hãng + dán lại phim cách nhiệt.",
        ),
    },
    "lamp broken": {
        "low": (
            600_000,
            1_500_000,
            "Nứt nhẹ mặt đèn: Hàn phục hồi vỏ đèn, thay mặt mica hoặc đánh bóng phủ nano chống ố.",
        ),
        "medium": (
            1_500_000,
            3_800_000,
            "Vỡ mặt kính/vỏ cụm đèn: Thay mặt kính đèn pha/hậu chuyên dụng, đi lại keo chống nước tuyệt đối.",
        ),
        "high": (
            3_800_000,
            9_500_000,
            "Vỡ nát cụm đèn diện tích lớn: Thay mới nguyên cụm đèn chiếu sáng/đèn hậu chính hãng và căn chỉnh chùm sáng.",
        ),
    },
    "tire flat": {
        "low": (
            150_000,
            450_000,
            "Xẹp lốp nhẹ: Kiểm tra rò rỉ, vá nấm trong lốp tiêu chuẩn và cân bằng động bánh xe.",
        ),
        "medium": (
            450_000,
            2_200_000,
            "Xẹp lốp / hư hại thành lốp vừa: Kiểm tra la-zăng, thay van cảm biến hoặc thay lốp mới phân khúc phổ thông.",
        ),
        "high": (
            2_200_000,
            4_800_000,
            "Xẹp lốp nặng / rách hỏng lốp: Thay mới lốp chính hãng (Michelin/Bridgestone) kết hợp cân chỉnh độ chụm thước lái.",
        ),
    },
}


def _round_vnd(amount: float, step: int = 50_000) -> int:
    """Làm tròn số tiền VNĐ tới bội số gần nhất của `step` (mặc định 50.000đ)."""
    return int(round(amount / step) * step)


def _clamp(val: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, val))


def _extract_mask_geometry(
    bmask: np.ndarray | None,
    bbox: list[float],
    image_hw: tuple[int, int] | None,
) -> dict[str, float]:
    """Trích xuất đặc trưng hình học bất biến (oriented bbox, độ lấp đầy elip, độ bẹp đáy lốp, chu vi)."""
    if image_hw is not None and image_hw[0] > 0 and image_hw[1] > 0:
        img_h, img_w = int(image_hw[0]), int(image_hw[1])
    elif bmask is not None and bmask.ndim == 2 and bmask.size > 0:
        img_h, img_w = int(bmask.shape[0]), int(bmask.shape[1])
    else:
        img_h, img_w = 800, 1200

    bw_px = max(2.0, (bbox[2] - bbox[0]) * img_w)
    bh_px = max(2.0, (bbox[3] - bbox[1]) * img_h)

    if bmask is not None and bmask.ndim == 2 and np.any(bmask):
        ys, xs = np.where(bmask)
        y1, y2 = int(ys.min()), int(ys.max())
        x1, x2 = int(xs.min()), int(xs.max())
        mw_px = float(max(2, x2 - x1 + 1))
        mh_px = float(max(2, y2 - y1 + 1))
        mask_px = float(len(xs))

        # Đo độ biến dạng / xẹp bẹp ở nửa dưới mask (dùng cho lốp xe, bất biến với zoom & góc nghiêng)
        mid_y = y1 + max(1, int(mh_px) // 2)
        top_px = float(np.count_nonzero(bmask[y1:mid_y, x1 : x2 + 1]))
        bot_px = float(np.count_nonzero(bmask[mid_y : y2 + 1, x1 : x2 + 1]))
        bot_top_ratio = bot_px / max(1.0, top_px)

        band_h = max(1, int(round(0.08 * mh_px)))
        bot_band = bmask[max(y1, y2 - band_h + 1) : y2 + 1, x1 : x2 + 1]
        bot_cols = np.where(bot_band.any(axis=0))[0]
        bot_contact_span = (
            float(bot_cols.max() - bot_cols.min() + 1) / mw_px
            if len(bot_cols) > 0
            else 0.54
        )

        # Oriented bounding box (bất biến góc xoay cho vết xước/nứt chéo hoặc móp nghiêng)
        mask_u8 = (bmask[y1 : y2 + 1, x1 : x2 + 1].astype(np.uint8)) * 255
        contours, _ = cv2.findContours(
            mask_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
        )
        if contours:
            largest = max(contours, key=cv2.contourArea)
            perimeter_px = float(cv2.arcLength(largest, True))
            (_, _), (rw, rh), _ = cv2.minAreaRect(largest)
            rot_long_px = float(max(rw, rh, 2.0))
            rot_short_px = float(max(min(rw, rh), 1.5))
        else:
            perimeter_px = 2.0 * (mw_px + mh_px)
            rot_long_px = max(mw_px, mh_px)
            rot_short_px = min(mw_px, mh_px)
    else:
        mw_px, mh_px = bw_px, bh_px
        mask_px = max(1.0, bw_px * bh_px * 0.72)
        bot_top_ratio = 1.12
        bot_contact_span = 0.68
        rot_long_px = max(mw_px, mh_px)
        rot_short_px = min(mw_px, mh_px)
        perimeter_px = 2.0 * (mw_px + mh_px)

    ellipse_px = max(1.0, (math.pi / 4.0) * mw_px * mh_px)
    ellipse_fill = mask_px / ellipse_px
    rot_fill = mask_px / max(1.0, rot_long_px * rot_short_px)

    # Điểm biến dạng xẹp lốp [0..1]: hình chiếu của bánh xe tròn ở MỌI góc chụp là hình elip đối xứng
    # tâm (bot_top_ratio = 1.0, bot_contact_span ≈ 0.54). Khi lốp xẹp, cao su bẹp rộng ở đáy làm cả 2 chỉ số tăng.
    asym_score = _clamp((bot_top_ratio - 1.03) / 0.24, 0.0, 1.0)
    flat_score = _clamp((bot_contact_span - 0.58) / 0.36, 0.0, 1.0)
    tire_collapse_score = round(0.60 * asym_score + 0.40 * flat_score, 4)

    return {
        "img_w": float(img_w),
        "img_h": float(img_h),
        "mw_px": mw_px,
        "mh_px": mh_px,
        "mask_px": mask_px,
        "rot_long_px": rot_long_px,
        "rot_short_px": rot_short_px,
        "perimeter_px": perimeter_px,
        "ellipse_fill": ellipse_fill,
        "rot_fill": rot_fill,
        "tire_collapse_score": tire_collapse_score,
    }


def _detect_vn_license_plate_scale(bgr: np.ndarray | None) -> dict[str, Any] | None:
    """Phát hiện biển số xe chuẩn Việt Nam (biển dài 52×11 cm hoặc biển vuông 33×16.5 cm)
    làm thước đo vật lý (cm/pixel) khi trong ảnh không có bánh xe làm mốc tham chiếu.
    Chỉ trả về khi ứng viên đạt độ tương phản ký tự & tỷ lệ khung chặt chẽ để tránh bắt nhầm.
    """
    if bgr is None or bgr.ndim != 3 or bgr.size == 0:
        return None
    img_h, img_w = bgr.shape[:2]
    if min(img_h, img_w) < 120:
        return None

    img_area = float(img_h * img_w)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    blur = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blur, 60, 180)
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
    closed = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, kernel)

    contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return None

    best_score = 0.0
    best_result: dict[str, Any] | None = None

    # Sắp theo diện tích giảm dần, chỉ xét tối đa 40 contour lớn nhất để đảm bảo tốc độ (<5ms)
    top_contours = sorted(contours, key=cv2.contourArea, reverse=True)[:40]
    for cnt in top_contours:
        c_area = float(cv2.contourArea(cnt))
        area_frac = c_area / img_area
        if area_frac < 0.0035 or area_frac > 0.12:
            continue

        rect = cv2.minAreaRect(cnt)
        (_, _), (rw, rh), _ = rect
        long_px = float(max(rw, rh))
        short_px = float(min(rw, rh))
        if long_px < 0.07 * img_w or short_px < 14.0:
            continue

        rect_area = max(1.0, long_px * short_px)
        rectangularity = c_area / rect_area
        if rectangularity < 0.78:
            continue

        aspect = long_px / short_px
        # Phân loại biển dài VN (52x11 cm, ratio ~4.73) vs biển vuông VN (33x16.5 cm, ratio ~2.00)
        if 3.60 <= aspect <= 5.60:
            plate_w_cm, nominal_aspect = 52.0, 52.0 / 11.0
        elif 1.65 <= aspect <= 2.45:
            plate_w_cm, nominal_aspect = 33.0, 33.0 / 16.5
        else:
            continue

        x, y, bw, bh = cv2.boundingRect(cnt)
        # Bỏ qua ứng viên chạm sát mép ảnh (bị cắt mất một phần biển số)
        if x <= 2 or y <= 2 or (x + bw) >= (img_w - 2) or (y + bh) >= (img_h - 2):
            continue
        # Biển số xe luôn nằm ngang (hoặc nghiêng nhẹ), loại bỏ hình chữ nhật dựng đứng
        if bh > bw * 0.95:
            continue

        roi_gray = gray[y : y + bh, x : x + bw]
        if roi_gray.size == 0:
            continue
        # Biển số nền trắng hoặc vàng sáng -> độ sáng trung vị cao, đồng thời có chữ đậm bên trong
        median_luma = float(np.median(roi_gray))
        if median_luma < 140.0:
            continue

        roi_edges = edges[y : y + bh, x : x + bw]
        edge_density = float(np.count_nonzero(roi_edges)) / float(roi_edges.size)
        if edge_density < 0.07:
            continue

        dark_ratio = float(np.count_nonzero(roi_gray < median_luma * 0.62)) / float(roi_gray.size)
        if not (0.07 <= dark_ratio <= 0.45):
            continue

        # Bù phối cảnh nhẹ nếu tỷ lệ thực tế bị co ngang so với tỷ lệ chuẩn biển số VN
        persp_factor = _clamp(nominal_aspect / max(1.0, aspect), 1.0, 1.45) if aspect < nominal_aspect * 0.90 else 1.0
        score = rectangularity * edge_density * math.sqrt(area_frac)
        if score > best_score:
            best_score = score
            best_result = {
                "cm_per_px": plate_w_cm / long_px,
                "persp_factor": persp_factor,
                "source": "license_plate",
            }

    return best_result


def _calibrate_scene_scale(
    raw_items: list[dict[str, Any]],
    image_hw: tuple[int, int],
    seg_key: str,
    bgr: np.ndarray | None = None,
) -> dict[str, Any] | None:
    """Hiệu chuẩn thước đo vật lý (cm/pixel) cho toàn ảnh theo thứ tự ưu tiên:
    1. Bánh xe (`tire flat`) không bị cắt mép — dùng đường kính bánh xe theo phân khúc.
    2. Biển số xe chuẩn Việt Nam (52×11 cm hoặc 33×16.5 cm) nếu phát hiện rõ trong ảnh.
    """
    img_h, img_w = image_hw
    min_dim = float(min(img_h, img_w))
    tire_diam_cm = TIRE_OUTER_DIAMETER_CM.get(seg_key, 63.5)

    best_anchor: dict[str, Any] | None = None
    best_span = 0.0
    for item in raw_items:
        if item["cname"] != "tire flat":
            continue
        bb = item["bbox_norm"]
        # Bỏ qua nếu bánh xe bị cắt cụt cả 2 đầu sát viền ảnh
        clipped_x = bb[0] <= 0.008 and bb[2] >= 0.992
        clipped_y = bb[1] <= 0.008 and bb[3] >= 0.992
        if clipped_x or clipped_y:
            continue
        geom = item["geom"]
        major_px = max(geom["mw_px"], geom["mh_px"])
        minor_px = min(geom["mw_px"], geom["mh_px"])
        if major_px < 0.12 * min_dim:
            continue
        if major_px > best_span:
            best_span = major_px
            aspect = minor_px / max(1.0, major_px)
            # Nếu aspect < 0.80 => ảnh chụp xiên từ hông xe, trục ngang bị co ngắn bởi cos(theta)
            persp_factor = _clamp(0.88 / max(0.30, aspect), 1.0, 1.75) if aspect < 0.80 else 1.0
            best_anchor = {
                "cm_per_px": tire_diam_cm / major_px,
                "persp_factor": persp_factor,
                "source": "wheel",
            }
    if best_anchor is not None:
        return best_anchor

    return _detect_vn_license_plate_scale(bgr)


def _compute_physical_area_and_dims(
    area_ratio: float,
    bbox: list[float],
    *,
    class_name: str = "dent",
    seg_key: str = "standard",
    bmask: np.ndarray | None = None,
    image_hw: tuple[int, int] | None = None,
    scene_scale: dict[str, float] | None = None,
    geom: dict[str, float] | None = None,
) -> tuple[float, str]:
    """Ước tính diện tích vật lý thực tế (cm²) và kích thước (rộng × cao cm) đã chuẩn hóa
    theo góc chụp (bù co ngắn phối cảnh 3D) và khoảng cách camera (chống phóng đại khi chụp cận cảnh).
    """
    g = geom or _extract_mask_geometry(bmask, bbox, image_hw)
    rot_area_ratio = (g["rot_long_px"] * g["rot_short_px"]) / max(
        1.0, g["img_w"] * g["img_h"]
    )
    s_box = math.sqrt(max(1e-5, rot_area_ratio))
    body_scale = PANEL_BODY_SCALE.get(seg_key, 1.0)

    # 1. Lớp LỐP XE (tire flat): bất biến tuyệt đối với zoom & góc chụp nhờ tỷ lệ lấp đầy hình chiếu elip
    if class_name == "tire flat":
        tire_d = TIRE_OUTER_DIAMETER_CM.get(seg_key, 63.5)
        wheel_circle_cm2 = (math.pi / 4.0) * (tire_d ** 2)
        eta = _clamp(g["ellipse_fill"], 0.65, 1.00)
        area_cm2 = round(eta * TIRE_RUBBER_SURFACE_RATIO * wheel_circle_cm2, 1)
        collapse = g["tire_collapse_score"]
        eff_h = round(tire_d * (0.86 if collapse >= 0.55 else 0.93), 1)
        eff_w = round(tire_d, 1)
        return area_cm2, f"~ {eff_w} × {eff_h} cm"

    # 2. Lớp CỤM ĐÈN (lamp broken): neo theo giới hạn kích thước vật lý cụm đèn pha/hậu + chống zoom cận
    if class_name == "lamp broken":
        lw_cm, lh_cm = LAMP_REF_DIMS_CM.get(seg_key, (40.0, 19.0))
        max_lamp_cm2 = round(0.86 * lw_cm * lh_cm, 1)
        if scene_scale is not None:
            raw_cm2 = g["mask_px"] * (scene_scale["cm_per_px"] ** 2) * scene_scale["persp_factor"]
        else:
            eff_frame_cm2 = (9200.0 * body_scale) / (1.0 + 10.5 * (s_box ** 1.75))
            rot_ratio = g["rot_short_px"] / max(1.0, g["rot_long_px"])
            persp = _clamp(0.48 / max(0.18, rot_ratio), 1.0, 1.38) if rot_ratio < 0.42 else 1.0
            raw_cm2 = area_ratio * eff_frame_cm2 * persp
        area_cm2 = round(_clamp(raw_cm2, 12.0, max_lamp_cm2), 1)
        cm_per_px = math.sqrt(area_cm2 / max(1.0, g["mask_px"]))
        eff_w = round(_clamp(g["rot_long_px"] * cm_per_px, 3.0, lw_cm * 1.05), 1)
        eff_h = round(_clamp(area_cm2 / max(1.0, eff_w), 2.0, lh_cm * 1.05), 1)
        return area_cm2, f"~ {eff_w} × {eff_h} cm"

    # 3. Lớp KÍNH XE (glass shatter): bù góc nghiêng mặt kính chắn gió & giảm hiệu ứng zoom cận cảnh
    if class_name == "glass shatter":
        max_glass_cm2 = GLASS_MAX_ZONE_CM2.get(seg_key, 3300.0)
        if scene_scale is not None:
            raw_cm2 = g["mask_px"] * (scene_scale["cm_per_px"] ** 2) * min(1.45, scene_scale["persp_factor"])
        else:
            eff_frame_cm2 = (10800.0 * body_scale) / (1.0 + 6.5 * (s_box ** 1.70))
            rot_ratio = g["rot_short_px"] / max(1.0, g["rot_long_px"])
            persp = _clamp(0.68 / max(0.25, rot_ratio), 1.0, 1.35) if rot_ratio < 0.55 else 1.0
            raw_cm2 = area_ratio * eff_frame_cm2 * persp
        area_cm2 = round(_clamp(raw_cm2, 15.0, max_glass_cm2), 1)
        cm_per_px = math.sqrt(area_cm2 / max(1.0, g["mask_px"]))
        eff_w = max(2.5, round(g["rot_long_px"] * cm_per_px, 1))
        eff_h = max(2.0, round(g["rot_short_px"] * cm_per_px * _clamp(g["rot_fill"], 0.45, 1.0), 1))
        return area_cm2, f"~ {eff_w} × {eff_h} cm"

    # 4. Lớp TRẦY XƯỚC & NỨT VỠ (scratch, crack): đo theo chiều dài cung vết xước × bề rộng thực (bất biến xoay chéo)
    if class_name in ("scratch", "crack"):
        max_ribbon_cm2 = 1450.0 * body_scale
        if scene_scale is not None:
            raw_cm2 = g["mask_px"] * (scene_scale["cm_per_px"] ** 2) * scene_scale["persp_factor"]
        else:
            eff_frame_cm2 = (10200.0 * body_scale) / (1.0 + 7.8 * (s_box ** 1.72))
            raw_cm2 = area_ratio * eff_frame_cm2
        min_cm2 = 6.0 if class_name == "scratch" else 10.0
        area_cm2 = round(_clamp(raw_cm2, min_cm2, max_ribbon_cm2), 1)
        arc_px = max(
            g["rot_long_px"],
            min(g["rot_long_px"] * 1.35, g["perimeter_px"] * 0.46),
        )
        mean_w_px = g["mask_px"] / max(1.0, arc_px)
        cm_per_px = math.sqrt(area_cm2 / max(1.0, g["mask_px"]))
        eff_len = max(2.0, round(arc_px * cm_per_px, 1))
        eff_wid = max(0.8, round(mean_w_px * cm_per_px, 1))
        return area_cm2, f"~ {eff_len} × {eff_wid} cm"

    # 5. Lớp MÓP THÂN VỎ (dent) & các lớp thân vỏ khác: chuẩn hóa khoảng cách chụp cận + bù góc xiên bề mặt tôn
    max_dent_cm2 = 1850.0 * body_scale
    if scene_scale is not None:
        raw_cm2 = g["mask_px"] * (scene_scale["cm_per_px"] ** 2) * scene_scale["persp_factor"]
    else:
        eff_frame_cm2 = (10400.0 * body_scale) / (1.0 + 8.2 * (s_box ** 1.75))
        rot_ratio = g["rot_short_px"] / max(1.0, g["rot_long_px"])
        persp = (
            _clamp(0.62 / rot_ratio, 1.0, 1.30)
            if (0.25 <= rot_ratio < 0.52 and g["rot_fill"] >= 0.50)
            else 1.0
        )
        raw_cm2 = area_ratio * eff_frame_cm2 * persp
    area_cm2 = round(_clamp(raw_cm2, 10.0, max_dent_cm2), 1)
    cm_per_px = math.sqrt(area_cm2 / max(1.0, g["mask_px"]))
    eff_w = max(2.0, round(g["rot_long_px"] * cm_per_px * math.sqrt(_clamp(g["rot_fill"], 0.4, 1.0)), 1))
    eff_h = max(2.0, round(area_cm2 / max(1.0, eff_w), 1))
    return area_cm2, f"~ {eff_w} × {eff_h} cm"


def _compute_class_severity_and_progress(
    class_name: str,
    area_cm2: float,
    area_ratio: float,
    seg_key: str = "standard",
    tire_collapse_score: float | None = None,
) -> tuple[str, float]:
    """Xác định mức độ hư hỏng (low | medium | high) và hệ số nội suy giá [0..1]
    dựa trên kích thước vật lý đã chuẩn hóa (cm²) hoặc độ biến dạng hình học (với lốp),
    thay vì tỷ lệ % khung ảnh thô vốn bị lệch mạnh theo khoảng cách zoom.
    """
    if class_name == "tire flat":
        score = 0.75 if tire_collapse_score is None else tire_collapse_score
        if score < 0.25:
            return "low", _clamp(score / 0.25, 0.15, 1.0)
        if score < 0.55:
            return "medium", _clamp((score - 0.25) / 0.30, 0.10, 1.0)
        return "high", _clamp((score - 0.55) / 0.35, 0.20, 1.0)

    if class_name == "lamp broken":
        lw, lh = LAMP_REF_DIMS_CM.get(seg_key, (40.0, 19.0))
        ref_lamp_cm2 = max(100.0, 0.86 * lw * lh)
        ratio = area_cm2 / ref_lamp_cm2
        if ratio < 0.28:
            return "low", _clamp(ratio / 0.28, 0.10, 1.0)
        if ratio < 0.62:
            return "medium", _clamp((ratio - 0.28) / 0.34, 0.10, 1.0)
        return "high", _clamp((ratio - 0.62) / 0.38, 0.15, 1.0)

    # Ngưỡng diện tích thực tế (cm²) cho từng nhóm hư hỏng bề mặt
    thresholds: dict[str, tuple[float, float, float]] = {
        "glass shatter": (160.0, 750.0, 2200.0),
        "dent": (130.0, 480.0, 1350.0),
        "scratch": (95.0, 380.0, 1050.0),
        "crack": (110.0, 420.0, 1150.0),
    }
    low_th, med_th, max_th = thresholds.get(class_name, (130.0, 480.0, 1350.0))
    if area_cm2 < low_th:
        return "low", _clamp(area_cm2 / low_th, 0.08, 1.0)
    if area_cm2 < med_th:
        return "medium", _clamp((area_cm2 - low_th) / (med_th - low_th), 0.08, 1.0)
    return "high", _clamp((area_cm2 - med_th) / max(1.0, max_th - med_th), 0.10, 1.0)


def _estimate_damage_cost_and_plan(
    class_name: str,
    area_ratio: float,
    area_cm2: float,
    severity: str,
    price_multiplier: float = 1.0,
    vehicle_display: str = "Xe phổ thông",
    *,
    progress_override: float | None = None,
    seg_key: str = "standard",
    calibration_source: str = "heuristic",
) -> tuple[str, int, int, int, int, str, str]:
    """Tính giá sửa chữa (VNĐ) dựa trên diện tích vật lý đã chuẩn hóa (cm²), mức độ biến dạng và hệ số dòng xe."""
    label_vi = CLASS_LABELS_VI.get(class_name, class_name)
    class_rules = DAMAGE_PRICING_RULES.get(class_name, DAMAGE_PRICING_RULES["scratch"])
    base_min, base_max, plan = class_rules.get(severity, class_rules["medium"])

    if progress_override is not None:
        progress = _clamp(progress_override, 0.0, 1.0)
    else:
        _, progress = _compute_class_severity_and_progress(
            class_name, area_cm2, area_ratio, seg_key=seg_key
        )

    raw_base = base_min + progress * (base_max - base_min)
    base_cost = _round_vnd(raw_base, 50_000)
    base_cost = max(base_min, min(base_max, base_cost))

    # Nhân hệ số phân khúc dòng xe (price_multiplier)
    adj_min = _round_vnd(base_min * price_multiplier, 50_000)
    adj_max = _round_vnd(base_max * price_multiplier, 50_000)
    estimated_cost = _round_vnd(raw_base * price_multiplier, 50_000)
    estimated_cost = max(adj_min, min(adj_max, estimated_cost))

    if class_name == "tire flat":
        unit_note = f"Ước tính theo tình trạng lốp · dòng xe {vehicle_display}"
    else:
        unit_note = f"Ước tính theo mức độ hư hỏng (~{area_cm2} cm²) · dòng xe {vehicle_display}"

    return label_vi, base_cost, estimated_cost, adj_min, adj_max, unit_note, plan


def _build_recommended_items(
    damages: list[DamageRegion], price_multiplier: float
) -> list[RecommendedItem]:
    """Gợi ý các gói dịch vụ sửa chữa và phụ tùng thay thế trên sàn tương ứng với hư hỏng."""
    seen: set[str] = set()
    items: list[RecommendedItem] = []

    for d in damages:
        cname = d.class_name
        if cname in ("scratch", "dent", "crack") and "sv_dong_son" not in seen:
            seen.add("sv_dong_son")
            items.append(
                RecommendedItem(
                    id="sv3",
                    name="Dịch vụ Đồng sơn & Phục hồi thân vỏ chính hãng",
                    item_type="service",
                    category="Sơn & thân vỏ",
                    estimated_price_vnd=_round_vnd(2_500_000 * price_multiplier, 50_000),
                    link="/services?category=S%C6%A1n%20%26%20th%C3%A2n%20v%E1%BB%8F",
                    reason="Khắc phục triệt để vết trầy xước, móp méo, nứt cản trong phòng sơn tiêu chuẩn.",
                )
            )
        if cname == "tire flat" and "pt_lop" not in seen:
            seen.add("pt_lop")
            items.append(
                RecommendedItem(
                    id="pt1",
                    name="Lốp Michelin Primacy 4 chính hãng + Cân bằng động",
                    item_type="part",
                    category="Lốp xe",
                    estimated_price_vnd=_round_vnd(2_450_000 * price_multiplier, 50_000),
                    link="/parts",
                    reason="Thay thế lốp bị xẹp nặng / rách thành lốp đảm bảo an toàn vận hành.",
                )
            )
        if cname == "lamp broken" and "pt_den" not in seen:
            seen.add("pt_den")
            items.append(
                RecommendedItem(
                    id="pt_lamp",
                    name="Phục hồi mặt kính / Thay cụm đèn pha-hậu LED chính hãng",
                    item_type="part",
                    category="Đèn / Pha",
                    estimated_price_vnd=_round_vnd(2_200_000 * price_multiplier, 50_000),
                    link="/parts",
                    reason="Đảm bảo độ sáng tiêu chuẩn và chống hấp hơi nước tuyệt đối cho cụm đèn.",
                )
            )
        if cname == "glass shatter" and "sv_kinh" not in seen:
            seen.add("sv_kinh")
            items.append(
                RecommendedItem(
                    id="sv_glass",
                    name="Hàn kính chân không / Thay kính chắn gió an toàn nhiều lớp",
                    item_type="service",
                    category="Sửa chữa",
                    estimated_price_vnd=_round_vnd(3_200_000 * price_multiplier, 50_000),
                    link="/services?category=S%E1%BB%ADa%20ch%E1%BB%AFa",
                    reason="Xử lý nứt vỡ kính xe an toàn, cách âm và chịu lực theo chuẩn nhà sản xuất.",
                )
            )

    return items


def _compute_severity(
    area_ratio: float,
    *,
    class_name: str = "",
    area_cm2: float | None = None,
    seg_key: str = "standard",
    tire_collapse_score: float | None = None,
) -> str:
    """Tính mức độ nghiêm trọng dựa trên diện tích vật lý đã chuẩn hóa (cm²) hoặc độ biến dạng hình học."""
    if class_name and area_cm2 is not None:
        sev, _ = _compute_class_severity_and_progress(
            class_name,
            area_cm2,
            area_ratio,
            seg_key=seg_key,
            tire_collapse_score=tire_collapse_score,
        )
        return sev
    if area_ratio < 0.015:
        return "low"
    elif area_ratio < 0.05:
        return "medium"
    else:
        return "high"


def _compute_overall_severity(damages: list[DamageRegion]) -> str:
    """Tổng hợp mức độ nghiêm trọng chung dựa trên mức độ từng vùng & diện tích vật lý (cm²),
    tránh việc chụp cận cảnh 1 lỗi đơn lẻ (area_ratio lớn) bị đẩy nhầm lên CRITICAL.
    """
    if not damages:
        return "none"
    high_count = sum(1 for d in damages if d.severity == "high")
    med_count = sum(1 for d in damages if d.severity == "medium")
    non_tire_cm2 = sum(
        (d.estimated_area_cm2 or 0.0) for d in damages if d.class_name != "tire flat"
    )
    if high_count >= 2 or (high_count >= 1 and len(damages) >= 3) or non_tire_cm2 >= 1800.0:
        return "critical"
    elif high_count >= 1 or med_count >= 3 or non_tire_cm2 >= 550.0:
        return "high"
    elif med_count >= 1 or len(damages) >= 2 or non_tire_cm2 >= 130.0:
        return "medium"
    else:
        return "low"


def build_detection_summary_and_totals(
    damages: list[DamageRegion],
    overall_severity: str,
    vehicle_brand: str | None = None,
    vehicle_segment: str | None = None,
) -> dict[str, Any]:
    """Tổng hợp diện tích hư hỏng (%, px, cm²), hệ số dòng xe, chiết khấu combo và tổng chi phí."""
    veh_display, seg_key, seg_label, multiplier = resolve_vehicle_segment(
        vehicle_brand, vehicle_segment
    )

    if not damages:
        return {
            "vehicle_info": veh_display,
            "vehicle_segment": seg_key,
            "segment_label_vi": seg_label,
            "price_multiplier": multiplier,
            "total_area_ratio": 0.0,
            "total_mask_area_px": 0,
            "total_estimated_area_cm2": 0.0,
            "subtotal_cost_vnd": 0,
            "combo_discount_vnd": 0,
            "combo_discount_note": "",
            "total_estimated_cost_vnd": 0,
            "total_min_cost_vnd": 0,
            "total_max_cost_vnd": 0,
            "recommended_items": [],
            "summary": f"[{veh_display}] Không phát hiện hư hỏng trên xe.",
            "overall_assessment": (
                f"Hệ thống AI không phát hiện vết trầy xước, móp méo hay hư hỏng ngoại thất nào trên ảnh "
                f"đối với dòng xe {veh_display}. Chi phí sửa chữa dự kiến: 0 VNĐ."
            ),
        }

    # Tách riêng diện tích hư hỏng thân vỏ/bề mặt khỏi lốp xe (`tire flat`):
    # lốp xe tính theo độ biến dạng xẹp lốp chứ không cộng diện tích cả bánh xe vào cm² thân vỏ.
    body_damages = [d for d in damages if d.class_name != "tire flat"]
    tire_damages = [d for d in damages if d.class_name == "tire flat"]

    area_source = body_damages if body_damages else damages
    total_area_ratio = round(float(sum(d.area_ratio for d in area_source)), 4)
    total_mask_px = int(sum(d.mask_area_px for d in damages))
    total_area_cm2 = (
        round(float(sum(d.estimated_area_cm2 for d in body_damages)), 1)
        if body_damages
        else 0.0
    )
    subtotal_est = int(sum(d.estimated_cost_vnd for d in damages))
    total_min = int(sum(d.min_cost_vnd for d in damages))
    total_max = int(sum(d.max_cost_vnd for d in damages))

    # Không áp dụng chiết khấu combo — cộng đúng tổng chi phí các vùng hư hỏng
    combo_discount = 0
    combo_note = ""
    final_est = subtotal_est
    final_min = total_min
    final_max = total_max

    severity_vi_map = {
        "low": "Nhẹ",
        "medium": "Trung bình",
        "high": "Nặng",
        "critical": "Rất nặng",
    }
    sev_vi = severity_vi_map.get(overall_severity, "Trung bình")

    parts = [
        (
            f"{(d.class_label_vi or d.class_name).split(' (')[0]} (ước tính {d.estimated_cost_vnd:,.0f} VNĐ)"
            if d.class_name == "tire flat"
            else f"{(d.class_label_vi or d.class_name).split(' (')[0]} (~{d.estimated_area_cm2} cm², ước tính {d.estimated_cost_vnd:,.0f} VNĐ)"
        ).replace(",", ".")
        for d in damages
    ]
    est_fmt = f"{final_est:,.0f}".replace(",", ".")
    min_fmt = f"{final_min:,.0f}".replace(",", ".")
    max_fmt = f"{final_max:,.0f}".replace(",", ".")

    if body_damages and tire_damages:
        area_summary_str = (
            f"diện tích thân vỏ ước tính ~{total_area_cm2} cm² kèm {len(tire_damages)} vấn đề về lốp"
        )
    elif body_damages:
        area_summary_str = f"diện tích thân vỏ ước tính ~{total_area_cm2} cm²"
    else:
        area_summary_str = f"{len(tire_damages)} vấn đề về lốp xe"

    summary = (
        f"Xe {veh_display}: phát hiện {len(damages)} vị trí hư hỏng ({area_summary_str}), "
        f"mức độ {sev_vi}. Chi phí tham khảo: {est_fmt} VNĐ ({min_fmt} – {max_fmt} VNĐ)."
    )
    overall_assessment = (
        f"Đánh giá sơ bộ cho xe **{veh_display}**: Hệ thống phát hiện {len(damages)} vị trí hư hỏng gồm: "
        f"{'; '.join(parts)}. Mức độ tổng thể: **{sev_vi}**. "
        + (f"{combo_note} " if combo_note else "")
        + f"Tổng chi phí sửa chữa tham khảo: **{est_fmt} VNĐ** "
        f"(dao động khoảng {min_fmt} – {max_fmt} VNĐ). "
        f"Kỹ thuật viên sẽ kiểm tra trực tiếp tại xưởng để chốt báo giá chính xác."
    )

    recommended = _build_recommended_items(damages, multiplier)

    return {
        "vehicle_info": veh_display,
        "vehicle_segment": seg_key,
        "segment_label_vi": seg_label,
        "price_multiplier": multiplier,
        "total_area_ratio": total_area_ratio,
        "total_mask_area_px": total_mask_px,
        "total_estimated_area_cm2": total_area_cm2,
        "subtotal_cost_vnd": subtotal_est,
        "combo_discount_vnd": combo_discount,
        "combo_discount_note": combo_note,
        "total_estimated_cost_vnd": final_est,
        "total_min_cost_vnd": final_min,
        "total_max_cost_vnd": final_max,
        "recommended_items": recommended,
        "summary": summary,
        "overall_assessment": overall_assessment,
    }


def detect_possible_cross_image_duplicates(damages: list[DamageRegion]) -> list[str]:
    """Cảnh báo nếu nhiều ảnh khác nhau cùng phát hiện 1 loại hư hỏng có mức độ và diện tích
    gần tương đương (có khả năng chụp cùng 1 vết ở 2 góc khác nhau) để người dùng chọn bỏ tick.
    """
    warnings: list[str] = []
    seen_pairs: set[tuple[int, int, str]] = set()
    for i in range(len(damages)):
        d1 = damages[i]
        idx1 = d1.image_index
        if not idx1:
            continue
        for j in range(i + 1, len(damages)):
            d2 = damages[j]
            idx2 = d2.image_index
            if not idx2 or idx1 == idx2:
                continue
            if d1.class_name != d2.class_name or d1.severity != d2.severity:
                continue
            pair_key = (min(idx1, idx2), max(idx1, idx2), d1.class_name)
            if pair_key in seen_pairs:
                continue
            if d1.class_name == "tire flat":
                similar = True
            else:
                a1 = max(1.0, d1.estimated_area_cm2)
                a2 = max(1.0, d2.estimated_area_cm2)
                similar = abs(a1 - a2) / max(a1, a2) <= 0.30
            if similar:
                seen_pairs.add(pair_key)
                label = d1.class_label_vi or CLASS_LABELS_VI.get(d1.class_name, d1.class_name)
                if d1.class_name == "tire flat":
                    warnings.append(
                        f"Ảnh #{pair_key[0]} và Ảnh #{pair_key[1]} đều phát hiện {label} — nếu chụp cùng 1 bánh xe từ 2 góc, hãy bỏ chọn 1 vùng để tránh tính trùng chi phí."
                    )
                else:
                    avg_cm2 = round((d1.estimated_area_cm2 + d2.estimated_area_cm2) / 2.0, 1)
                    warnings.append(
                        f"Ảnh #{pair_key[0]} và Ảnh #{pair_key[1]} đều phát hiện {label} diện tích tương đương (~{avg_cm2} cm²) — nếu là cùng 1 vết chụp từ 2 góc, hãy bỏ chọn 1 vùng để tránh tính trùng chi phí."
                    )
    return warnings


def _xywh2xyxy(boxes: np.ndarray) -> np.ndarray:
    """Convert [cx, cy, w, h] to [x1, y1, x2, y2]."""
    out = np.empty_like(boxes)
    out[:, 0] = boxes[:, 0] - boxes[:, 2] / 2
    out[:, 1] = boxes[:, 1] - boxes[:, 3] / 2
    out[:, 2] = boxes[:, 0] + boxes[:, 2] / 2
    out[:, 3] = boxes[:, 1] + boxes[:, 3] / 2
    return out


def _nms(boxes: np.ndarray, scores: np.ndarray, iou_threshold: float) -> list[int]:
    """Pure numpy NMS."""
    x1, y1, x2, y2 = boxes[:, 0], boxes[:, 1], boxes[:, 2], boxes[:, 3]
    areas = (x2 - x1) * (y2 - y1)
    order = scores.argsort()[::-1]
    keep = []
    while order.size:
        i = order[0]
        keep.append(int(i))
        xx1 = np.maximum(x1[i], x1[order[1:]])
        yy1 = np.maximum(y1[i], y1[order[1:]])
        xx2 = np.minimum(x2[i], x2[order[1:]])
        yy2 = np.minimum(y2[i], y2[order[1:]])
        inter = np.maximum(0.0, xx2 - xx1) * np.maximum(0.0, yy2 - yy1)
        iou = inter / (areas[i] + areas[order[1:]] - inter + 1e-7)
        order = order[np.where(iou <= iou_threshold)[0] + 1]
    return keep


def _sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-np.clip(x, -50.0, 50.0)))


class YoloOnnxDetector:
    """Wraps a YOLOv8-seg ONNX model for vehicle damage detection & instance segmentation."""

    def __init__(self, model_path: str | Path | None = None) -> None:
        target_path = Path(model_path or settings.onnx_model_path)
        if not target_path.exists():
            candidates = [
                Path(__file__).resolve().parent.parent / "models" / "yolov8s-seg.onnx",
                Path(__file__).resolve().parent.parent / "models" / "yolov8m-seg.onnx",
                Path("/models/yolov8s-seg.onnx"),
            ]
            for c in candidates:
                if c.exists():
                    target_path = c
                    break

        path_str = str(target_path)
        providers = ["CUDAExecutionProvider", "CPUExecutionProvider"]
        self.session = ort.InferenceSession(path_str, providers=providers)
        self.input_name = self.session.get_inputs()[0].name

        meta = self.session.get_modelmeta().custom_metadata_map
        if "names" in meta:
            try:
                names_dict = ast.literal_eval(meta["names"])
                self.classes = [names_dict[i] for i in sorted(names_dict.keys())]
            except Exception:
                self.classes = settings.damage_classes
        else:
            self.classes = settings.damage_classes

        input_shape = self.session.get_inputs()[0].shape
        if len(input_shape) >= 4 and isinstance(input_shape[2], int):
            self.input_size = input_shape[2]
        elif "imgsz" in meta:
            try:
                imgsz_val = ast.literal_eval(meta["imgsz"])
                self.input_size = imgsz_val[0] if isinstance(imgsz_val, list) else int(imgsz_val)
            except Exception:
                self.input_size = settings.input_size
        else:
            self.input_size = settings.input_size

        logger.info(
            "YOLO-seg ONNX loaded from %s (classes=%s, input_size=%d)",
            path_str, self.classes, self.input_size
        )

    def _preprocess(self, bgr: np.ndarray) -> tuple[np.ndarray, float, tuple[int, int], tuple[int, int]]:
        """Letterbox resize + normalization."""
        h, w = bgr.shape[:2]
        scale = min(self.input_size / h, self.input_size / w)
        new_h, new_w = int(round(h * scale)), int(round(w * scale))
        resized = cv2.resize(bgr, (new_w, new_h), interpolation=cv2.INTER_LINEAR)
        pad_h = self.input_size - new_h
        pad_w = self.input_size - new_w
        top, left = pad_h // 2, pad_w // 2
        padded = cv2.copyMakeBorder(
            resized, top, pad_h - top, left, pad_w - left,
            cv2.BORDER_CONSTANT, value=(114, 114, 114)
        )
        rgb = cv2.cvtColor(padded, cv2.COLOR_BGR2RGB)
        tensor = rgb.astype(np.float32) / 255.0
        tensor = np.transpose(tensor, (2, 0, 1))[np.newaxis]  # NCHW
        return tensor, scale, (top, left), (new_h, new_w)

    def _decode_single_mask(
        self,
        mask_coeff: np.ndarray,
        proto: np.ndarray,
        box_in: np.ndarray,
        pad_top: int,
        pad_left: int,
        new_h: int,
        new_w: int,
        orig_h: int,
        orig_w: int,
    ) -> np.ndarray:
        """Giải mã mask phân đoạn (Instance Segmentation Mask) từ 32 hệ số mask và prototype tensor [32, 160, 160]."""
        _, mh, mw = proto.shape
        logits = np.tensordot(mask_coeff, proto, axes=([0], [0]))
        prob = _sigmoid(logits)

        scale_x = mw / float(self.input_size)
        scale_y = mh / float(self.input_size)
        mx1 = max(0, int(np.floor(box_in[0] * scale_x)))
        my1 = max(0, int(np.floor(box_in[1] * scale_y)))
        mx2 = min(mw, int(np.ceil(box_in[2] * scale_x)))
        my2 = min(mh, int(np.ceil(box_in[3] * scale_y)))

        cropped_prob = np.zeros_like(prob, dtype=np.float32)
        if mx2 > mx1 and my2 > my1:
            cropped_prob[my1:my2, mx1:mx2] = prob[my1:my2, mx1:mx2]

        mask_input = cv2.resize(cropped_prob, (self.input_size, self.input_size), interpolation=cv2.INTER_LINEAR)
        mask_unpadded = mask_input[pad_top : pad_top + new_h, pad_left : pad_left + new_w]

        if mask_unpadded.size == 0:
            return np.zeros((orig_h, orig_w), dtype=bool)
        mask_orig = cv2.resize(mask_unpadded, (orig_w, orig_h), interpolation=cv2.INTER_LINEAR)
        return mask_orig > 0.5

    def detect_with_masks(
        self,
        bgr: np.ndarray,
        conf_threshold: float | None = None,
        vehicle_brand: str | None = None,
        vehicle_segment: str | None = None,
    ) -> tuple[list[DamageRegion], list[np.ndarray]]:
        """Chạy inference trả về danh sách vùng hư hỏng (với diện tích mask, cm² & giá theo dòng xe) kèm binary_mask."""
        conf = conf_threshold or settings.conf_threshold
        veh_display, seg_key, _, price_multiplier = resolve_vehicle_segment(
            vehicle_brand, vehicle_segment
        )

        h, w = bgr.shape[:2]
        total_image_px = float(h * w)
        tensor, scale, (pad_top, pad_left), (new_h, new_w) = self._preprocess(bgr)

        outputs = self.session.run(None, {self.input_name: tensor})
        pred = outputs[0][0].T  # [8400, 4 + num_classes + 32]
        proto = outputs[1][0] if len(outputs) > 1 else None

        num_classes = len(self.classes)
        boxes_raw = pred[:, :4]  # cx, cy, w, h
        class_scores = pred[:, 4 : 4 + num_classes]
        mask_coeffs = pred[:, 4 + num_classes :] if proto is not None else None

        class_ids = class_scores.argmax(axis=1)
        confidences = class_scores.max(axis=1)

        valid = confidences >= conf
        boxes_raw = boxes_raw[valid]
        confidences = confidences[valid]
        class_ids = class_ids[valid]
        if mask_coeffs is not None:
            mask_coeffs = mask_coeffs[valid]

        if len(boxes_raw) == 0:
            return [], []

        boxes_xyxy = _xywh2xyxy(boxes_raw)

        keep = _nms(boxes_xyxy, confidences, settings.iou_threshold)
        keep = keep[: settings.max_detections]

        raw_items: list[dict[str, Any]] = []
        for idx in keep:
            box = boxes_xyxy[idx]
            x1 = (box[0] - pad_left) / scale
            y1 = (box[1] - pad_top) / scale
            x2 = (box[2] - pad_left) / scale
            y2 = (box[3] - pad_top) / scale

            x1n = max(0.0, min(1.0, float(x1 / w)))
            y1n = max(0.0, min(1.0, float(y1 / h)))
            x2n = max(0.0, min(1.0, float(x2 / w)))
            y2n = max(0.0, min(1.0, float(y2 / h)))
            bbox_area_ratio = (x2n - x1n) * (y2n - y1n)

            if proto is not None and mask_coeffs is not None:
                bmask = self._decode_single_mask(
                    mask_coeffs[idx],
                    proto,
                    box,
                    pad_top,
                    pad_left,
                    new_h,
                    new_w,
                    h,
                    w,
                )
                mask_area_px = int(np.count_nonzero(bmask))
                true_area_ratio = mask_area_px / total_image_px
            else:
                bmask = np.zeros((h, w), dtype=bool)
                mask_area_px = int(round(bbox_area_ratio * total_image_px))
                true_area_ratio = bbox_area_ratio

            cid = int(class_ids[idx])
            cname = self.classes[cid] if cid < len(self.classes) else f"class_{cid}"
            bbox_norm = [round(x1n, 4), round(y1n, 4), round(x2n, 4), round(y2n, 4)]
            geom = _extract_mask_geometry(bmask, bbox_norm, (h, w))
            raw_items.append(
                {
                    "idx": idx,
                    "cid": cid,
                    "cname": cname,
                    "bbox_norm": bbox_norm,
                    "bbox_area_ratio": bbox_area_ratio,
                    "bmask": bmask,
                    "mask_area_px": mask_area_px,
                    "true_area_ratio": true_area_ratio,
                    "geom": geom,
                }
            )

        # Hiệu chuẩn thước đo vật lý toàn cảnh: ưu tiên bánh xe, sau đó biển số xe VN
        scene_scale = _calibrate_scene_scale(raw_items, (h, w), seg_key, bgr=bgr)
        calibration_source = str(scene_scale.get("source", "heuristic")) if scene_scale else "heuristic"

        results: list[DamageRegion] = []
        binary_masks: list[np.ndarray] = []

        for item in raw_items:
            idx = item["idx"]
            cid = item["cid"]
            cname = item["cname"]
            bbox_norm = item["bbox_norm"]
            bbox_area_ratio = item["bbox_area_ratio"]
            bmask = item["bmask"]
            mask_area_px = item["mask_area_px"]
            true_area_ratio = item["true_area_ratio"]
            geom = item["geom"]

            area_cm2, dims_str = _compute_physical_area_and_dims(
                true_area_ratio,
                bbox_norm,
                class_name=cname,
                seg_key=seg_key,
                bmask=bmask,
                image_hw=(h, w),
                scene_scale=scene_scale,
                geom=geom,
            )
            sev, progress = _compute_class_severity_and_progress(
                cname,
                area_cm2,
                true_area_ratio,
                seg_key=seg_key,
                tire_collapse_score=geom["tire_collapse_score"],
            )

            (
                label_vi,
                base_cost,
                est_cost,
                min_cost,
                max_cost,
                unit_note,
                plan,
            ) = _estimate_damage_cost_and_plan(
                cname,
                true_area_ratio,
                area_cm2,
                sev,
                price_multiplier=price_multiplier,
                vehicle_display=veh_display,
                progress_override=progress,
                seg_key=seg_key,
                calibration_source=calibration_source,
            )

            results.append(
                DamageRegion(
                    class_name=cname,
                    class_label_vi=label_vi,
                    class_id=cid,
                    confidence=round(float(confidences[idx]), 4),
                    bbox=bbox_norm,
                    bbox_area_ratio=round(float(bbox_area_ratio), 4),
                    mask_area_px=mask_area_px,
                    area_ratio=round(float(true_area_ratio), 4),
                    estimated_area_cm2=area_cm2,
                    dimensions_cm_str=dims_str,
                    severity=sev,
                    base_cost_vnd=base_cost,
                    estimated_cost_vnd=est_cost,
                    min_cost_vnd=min_cost,
                    max_cost_vnd=max_cost,
                    unit_price_note=unit_note,
                    repair_recommendation=plan,
                    calibration_source=calibration_source,
                )
            )
            binary_masks.append(bmask)

        return results, binary_masks

    def detect(
        self,
        bgr: np.ndarray,
        conf_threshold: float | None = None,
        vehicle_brand: str | None = None,
        vehicle_segment: str | None = None,
    ) -> list[DamageRegion]:
        """Run inference and return damage regions (backward-compatible API)."""
        damages, _ = self.detect_with_masks(
            bgr, conf_threshold, vehicle_brand=vehicle_brand, vehicle_segment=vehicle_segment
        )
        return damages

    def draw_annotations(
        self,
        bgr: np.ndarray,
        damages: list[DamageRegion],
        binary_masks: list[np.ndarray],
    ) -> np.ndarray:
        """Vẽ mask bán trong suốt, đường viền contour, bounding box và nhãn thông số (cm² + VNĐ) lên ảnh."""
        annotated = bgr.copy()
        h, w = annotated.shape[:2]

        for d, bmask in zip(damages, binary_masks):
            color = CLASS_COLORS_BGR.get(d.class_name, (0, 200, 255))

            if bmask is not None and np.any(bmask):
                overlay_color = np.array(color, dtype=np.float32)
                annotated[bmask] = (
                    annotated[bmask].astype(np.float32) * 0.58 + overlay_color * 0.42
                ).astype(np.uint8)

                mask_u8 = (bmask.astype(np.uint8)) * 255
                contours, _ = cv2.findContours(
                    mask_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
                )
                cv2.drawContours(annotated, contours, -1, color, 2, lineType=cv2.LINE_AA)

            px1 = int(round(d.bbox[0] * w))
            py1 = int(round(d.bbox[1] * h))
            px2 = int(round(d.bbox[2] * w))
            py2 = int(round(d.bbox[3] * h))
            cv2.rectangle(annotated, (px1, py1), (px2, py2), color, 2, lineType=cv2.LINE_AA)

            cost_k = f"{d.estimated_cost_vnd / 1_000_000:.2f}M" if d.estimated_cost_vnd >= 1_000_000 else f"{d.estimated_cost_vnd // 1000}k"
            label = (
                f"{d.class_name} {d.confidence:.0%} | "
                f"~{d.estimated_area_cm2:.0f}cm2 ({d.area_ratio:.1%}) | {cost_k} VND"
            )
            font = cv2.FONT_HERSHEY_SIMPLEX
            font_scale = max(0.48, min(0.72, w / 1250.0))
            thickness = 2
            (tw, th), baseline = cv2.getTextSize(label, font, font_scale, thickness)

            label_y1 = max(0, py1 - th - baseline - 10)
            label_y2 = label_y1 + th + baseline + 10
            label_x2 = min(w, px1 + tw + 12)

            cv2.rectangle(annotated, (px1, label_y1), (label_x2, label_y2), color, -1)
            luminance = 0.114 * color[0] + 0.587 * color[1] + 0.299 * color[2]
            text_color = (20, 20, 20) if luminance > 170 else (255, 255, 255)
            cv2.putText(
                annotated,
                label,
                (px1 + 6, label_y2 - baseline - 4),
                font,
                font_scale,
                text_color,
                thickness,
                lineType=cv2.LINE_AA,
            )

        return annotated

    def detect_and_annotate(
        self,
        bgr: np.ndarray,
        conf_threshold: float | None = None,
        vehicle_brand: str | None = None,
        vehicle_segment: str | None = None,
    ) -> tuple[list[DamageRegion], np.ndarray, str]:
        """Chạy phát hiện + phân đoạn thực tế và trả về (damages, annotated_bgr, annotated_base64)."""
        damages, binary_masks = self.detect_with_masks(
            bgr,
            conf_threshold,
            vehicle_brand=vehicle_brand,
            vehicle_segment=vehicle_segment,
        )
        annotated_bgr = self.draw_annotations(bgr, damages, binary_masks)
        ok, buf = cv2.imencode(".jpg", annotated_bgr, [int(cv2.IMWRITE_JPEG_QUALITY), 92])
        b64_str = base64.b64encode(buf.tobytes()).decode("utf-8") if ok else ""
        return damages, annotated_bgr, b64_str
