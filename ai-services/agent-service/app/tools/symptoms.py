"""Tool: suggest_services_by_symptom – suggests strict, non-contradictory garage services from DB."""
from __future__ import annotations

import logging
import re
import unicodedata
from typing import Any, Optional

import httpx
from langchain_core.tools import tool
from pydantic import BaseModel, Field

from app.config import get_settings
from app.tools.damage_analysis import parse_brand_model

logger = logging.getLogger(__name__)
settings = get_settings()

# Các gói đại tu / thay thế nặng chỉ nên gợi ý khi khách mô tả rõ dấu hiệu nặng,
# tránh liệt kê dàn trải mâu thuẫn khi khách chỉ mô tả chung chung (VD: "điều hòa không ổn", "lốp có vấn đề").
HEAVY_OVERHAUL_CODES: set[str] = {
    "SON_PHUC_HOI_SAU",
    "SUA_VET_XUOC",
    "GO_MOP_NANG_SON_CHI_TIET",
    "SUA_MAY_NEN_DIEU_HOA",
    "SUA_HOP_SO",
    "THAY_PHUOC",
    "SUA_CHUA_TAY_LAI",
    "THAY_CAN_TRUOC_SAU",
    "THAY_CUM_DEN_PHA",
    "THAY_CUM_DEN_HAU",
    "THAY_KINH_CHAN_GIO",
    "THAY_KINH_CUA_SO",
    "THAY_LOP_MOI",
    "SUA_CHUA_KHONG_TAI",
}

LIGHT_ONLY_CODES: set[str] = {
    "PHUC_HOI_NHE_NGOAI_THAT",
    "GO_MOP_KHONG_SON",
    "VA_DAP_LOP",
}

SEVERE_CUE_WORDS: tuple[str, ...] = (
    "nặng",
    "sâu",
    "chạm tôn",
    "biến dạng",
    "vỡ nát",
    "vỡ toác",
    "nứt dài",
    "rách",
    "nổ lốp",
    "nổ",
    "phồng",
    "gãy",
    "chết lốc",
    "hỏng lốc",
    "hỏng máy nén",
    "trượt số mạnh",
    "chảy dầu phuộc",
    "chết máy",
)

# Bản đồ từ khóa chặt chẽ cho từng mã triệu chứng để hậu kiểm, chống khớp lan sang bộ phận không liên quan
STRICT_SYMPTOM_CUES: dict[str, tuple[tuple[str, ...], tuple[str, ...]]] = {
    # (toned_whole_words, ascii_multiword_or_safe_tokens)
    "PHANH_KEU_RUNG": (
        ("phanh", "thắng", "má phanh", "đĩa phanh"),
        ("phanh", "ma phanh", "dia phanh", "keu phanh", "dap phanh"),
    ),
    "DIEU_HOA_KHONG_MAT": (
        ("điều hòa", "điều hoà", "máy lạnh", "gas lạnh", "lọc gió điều hòa"),
        ("dieu hoa", "may lanh", "khong mat", "gas dieu hoa"),
    ),
    "XE_RUNG_GIAT": (
        ("rung giật", "hụt ga", "garanti", "bỏ máy", "chết máy", "kim phun", "bướm ga"),
        ("rung giat", "hut ga", "garanti", "chet may", "kim phun", "buom ga"),
    ),
    "DEN_BAO_LOI": (
        ("đèn báo lỗi", "cá vàng", "táp lô", "báo lỗi"),
        ("den bao loi", "check engine", "tap lo", "obd"),
    ),
    "KHO_NO_AC_QUY": (
        ("khó nổ", "không nổ", "đề yếu", "không đề", "ắc quy", "hết bình", "máy đề", "máy phát"),
        ("kho no", "khong no", "de yeu", "ac quy", "acquy", "het binh", "may de", "may phat"),
    ),
    "RO_RI_DAU_NUOC": (
        ("rò dầu", "chảy dầu", "chảy nhớt", "nước làm mát", "quá nhiệt", "nóng máy", "sôi nước", "két nước"),
        ("ro dau", "chay dau", "nuoc lam mat", "qua nhiet", "nong may", "soi nuoc", "ket nuoc"),
    ),
    "KEU_GAM_LECH_LAI": (
        ("kêu gầm", "lọc cọc", "phuộc", "giảm xóc", "thước lái", "lệch lái", "rô tuyn", "rung vô lăng", "gầm xe", "gầm kêu"),
        ("keu gam", "loc coc", "giam xoc", "thuoc lai", "lech lai", "ro tuyn", "rung vo lang"),
    ),
    "HOP_SO_GIAT_TRUOT": (
        ("hộp số", "sang số", "trượt số", "ly hợp", "trượt côn", "vào số"),
        ("hop so", "sang so", "truot so", "ly hop", "kho vao so"),
    ),
    "MOP_THAN_VO": (
        ("móp", "móp méo", "vết lõm", "bị lõm", "bị cấn", "thân vỏ"),
        ("mop meo", "than vo", "pdr", "dent"),
    ),
    "TRAY_XUOC_SON": (
        ("xước", "trầy", "trầy xước", "tróc sơn", "bạc màu", "quẹt xe", "vết quẹt"),
        ("tray xuoc", "tray son", "son dam", "scratch"),
    ),
    "NUT_VO_CAN": (
        ("nứt cản", "vỡ cản", "hở cản", "ba đờ sốc", "cản trước", "cản sau"),
        ("nut can", "vo can", "ba do soc", "bumper"),
    ),
    "NUT_VO_KINH": (
        ("vỡ kính", "nứt kính", "rạn kính", "kính chắn gió", "kính cửa"),
        ("vo kinh", "nut kinh", "kinh chan gio", "glass shatter"),
    ),
    "VO_HONG_DEN": (
        ("vỡ đèn", "nứt đèn", "đèn pha", "đèn hậu", "xi nhan", "đèn không sáng", "hấp hơi đèn"),
        ("vo den", "den pha", "den hau", "xi nhan", "lamp broken"),
    ),
    "XEP_NO_LOP": (
        ("lốp", "vỏ xe", "xẹp lốp", "thủng lốp", "dính đinh", "nổ lốp", "rách lốp", "van lốp", "bánh xe"),
        ("xep lop", "thung lop", "dinh dinh", "no lop", "rach lop", "lop xe", "tire flat"),
    ),
    "CUA_KINH_DIEN_KET": (
        ("kính điện", "lên kính", "kẹt kính", "khóa cửa", "tay nắm cửa", "gương chiếu hậu", "gập gương"),
        ("kinh dien", "khoa cua", "tay nam cua", "guong chieu hau", "gap guong"),
    ),
    "KIEM_TRA_AN_TOAN": (
        ("đi xa", "đường dài", "kiểm tra tổng quát", "bảo dưỡng định kỳ", "kiểm tra xe cũ"),
        ("di xa", "duong dai", "kiem tra tong quat", "bao duong dinh ky", "kiem tra xe cu"),
    ),
}


def _tokenize_space_padded(text: str, strip_accents: bool = False) -> str:
    s = (text or "").strip().lower()
    if strip_accents:
        s = unicodedata.normalize("NFD", s)
        s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
        s = s.replace("đ", "d")
    s = re.sub(r"[^\w]+", " ", s, flags=re.UNICODE)
    s = re.sub(r"\s+", " ", s).strip()
    return f" {s} " if s else ""


def is_symptom_strictly_relevant(sym_code: str | None, query: str) -> bool:
    """Kiểm tra triệu chứng trả về có thực sự khớp trực tiếp với lời mô tả của khách hay không."""
    if not sym_code:
        return True  # Tương thích ngược với mock/response không đính kèm symptomCode
    cues = STRICT_SYMPTOM_CUES.get(sym_code.strip().upper())
    if not cues:
        return True
    toned_q = _tokenize_space_padded(query, strip_accents=False)
    ascii_q = _tokenize_space_padded(query, strip_accents=True)
    toned_cues, ascii_cues = cues
    for w in toned_cues:
        tw = _tokenize_space_padded(w, strip_accents=False).strip()
        if tw and f" {tw} " in toned_q:
            return True
    for w in ascii_cues:
        aw = _tokenize_space_padded(w, strip_accents=True).strip()
        if aw and f" {aw} " in ascii_q:
            return True
    return False


def filter_non_contradictory_suggestions(
    items: list[dict[str, Any]],
    query: str,
) -> list[dict[str, Any]]:
    """Lọc bỏ các triệu chứng khớp nhầm và tránh liệt kê dàn trải các gói quá nặng/quá nhẹ mâu thuẫn nhau."""
    toned_q = _tokenize_space_padded(query, strip_accents=False)
    has_severe_cue = any(
        f" {_tokenize_space_padded(cue, False).strip()} " in toned_q
        for cue in SEVERE_CUE_WORDS
    )

    def _sym_code(it: dict[str, Any]) -> str | None:
        val = it.get("matchedSymptomCode") or it.get("symptomCode")
        return str(val).strip() if val else None

    # 1. Chỉ giữ các mục có matchedSymptomCode khớp chặt chẽ với mô tả (nếu response có mã triệu chứng)
    strictly_matched = [
        it for it in items if is_symptom_strictly_relevant(_sym_code(it), query)
    ]
    working = strictly_matched if strictly_matched else [
        it for it in items if not _sym_code(it)
    ]
    if not working:
        return []

    kept: list[dict[str, Any]] = []
    optional_count_by_sym: dict[str, int] = {}

    for it in working:
        stype = str(it.get("suggestionType") or "OPTIONAL").upper()
        scode = str(it.get("serviceCode") or "").strip().upper()
        sym_key = (_sym_code(it) or "_DEFAULT_").upper()

        # Nếu khách mô tả rõ dấu hiệu nặng (rách/nổ lốp, xước sâu chạm tôn...),
        # ẩn gói xử lý siêu nhẹ mâu thuẫn (như chỉ đánh bóng hoặc vá nhẹ) khi đã có gói nặng phù hợp.
        if has_severe_cue and scode in LIGHT_ONLY_CODES:
            has_heavy_sibling = any(
                (_sym_code(x) or "_DEFAULT_").upper() == sym_key
                and str(x.get("serviceCode") or "").strip().upper() in HEAVY_OVERHAUL_CODES
                for x in working
            )
            if has_heavy_sibling:
                continue

        if stype == "RECOMMENDED":
            kept.append(it)
            continue

        # Với mục OPTIONAL: nếu khách chỉ mô tả chung chung (chưa có dấu hiệu nặng), không liệt kê các gói đại tu/thay lớn
        if not has_severe_cue and scode in HEAVY_OVERHAUL_CODES:
            continue

        cnt = optional_count_by_sym.get(sym_key, 0)
        max_opt = 2 if has_severe_cue else 1
        if cnt < max_opt:
            kept.append(it)
            optional_count_by_sym[sym_key] = cnt + 1

    return kept


class SuggestServicesBySymptomInput(BaseModel):
    symptom_query: str = Field(
        ...,
        description="Mô tả triệu chứng xe đúng theo lời khách nói (VD: 'điều hòa không ổn', 'lốp có vấn đề', 'phanh kêu rít', 'khó nổ buổi sáng'). Không tự thêm bộ phận khách không nhắc tới.",
    )
    vehicle_brand: Optional[str] = Field(
        default=None,
        description="Hãng và dòng xe nếu khách có cung cấp (VD: 'Toyota Vios', 'Mazda CX-5', 'Mercedes C200') để tra giá ước tính ban đầu theo xe.",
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
        """Gợi ý dịch vụ đặt lịch ban đầu (khớp trực tiếp) và dịch vụ tham khảo thêm từ DB theo đúng triệu chứng khách mô tả."""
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
            raw_items = body.get("result") or body.get("data") or []
        except Exception as exc:
            logger.warning("suggest_services_by_symptom failed: %s", exc)
            return f"Không thể tra cứu gợi ý dịch vụ theo triệu chứng lúc này ({exc})."

        items = filter_non_contradictory_suggestions(raw_items, q)
        if not items:
            return (
                f"Chưa tìm thấy triệu chứng khớp trực tiếp với '{q}'. "
                "Để không đoán mò sai bộ phận, bạn có thể gợi ý khách mô tả rõ hơn biểu hiện của bộ phận đó "
                "hoặc đặt lịch kiểm tra ban đầu tại xưởng."
            )

        matched_symptoms = list(
            dict.fromkeys(
                str(it.get("matchedSymptomName") or it.get("symptomName")).strip()
                for it in items
                if (it.get("matchedSymptomName") or it.get("symptomName"))
            )
        )
        recommended = [
            it for it in items if str(it.get("suggestionType") or "").upper() == "RECOMMENDED"
        ]
        optional = [
            it for it in items if str(it.get("suggestionType") or "").upper() != "RECOMMENDED"
        ]

        vehicle_label = f" (áp dụng cho **{vehicle_brand.strip()}**)" if vehicle_brand and vehicle_brand.strip() else ""
        lines = [
            f"### 1. Triệu chứng / tình trạng nhận diện từ mô tả: '{q}'{vehicle_label}",
        ]
        if matched_symptoms:
            lines.append(
                "- **Nhóm triệu chứng khớp trực tiếp**: " + "; ".join(f"**{s}**" for s in matched_symptoms)
            )
        lines.extend([
            "",
            "### 2. Dịch vụ đề xuất đặt lịch ban đầu",
        ])

        def _format_item(item: dict[str, Any], badge: str) -> str:
            name = item.get("serviceName") or "Dịch vụ"
            code = item.get("serviceCode") or ""
            sid = item.get("serviceId") or ""
            dur = item.get("durationMinutes") or 0
            price_str = _fmt_vnd(item.get("unitPrice"))
            reason = item.get("reason") or ""
            psrc = item.get("pricingSource") or "BASE"
            src_tag = " (Giá DB theo xe)" if psrc in ("EXACT", "BRAND") else ""
            return (
                f"- [{badge}] **{name}** (`{code}`, ID: `{sid}`) — Thời gian dự kiến: **~{dur} phút** · "
                f"Giá ước tính ban đầu: **{price_str}**{src_tag}"
                + (f"\n  - *Lý do gợi ý*: {reason}" if reason else "")
            )

        if recommended:
            lines.append("**a) Mục khớp trực tiếp / Khuyên kiểm tra trước:**")
            for it in recommended:
                lines.append(_format_item(it, "⭐ Khuyên kiểm tra trước"))

        if optional:
            lines.append("**b) Mục gợi ý tham khảo thêm (khách tự cân nhắc):**")
            for it in optional:
                lines.append(_format_item(it, "🔹 Tùy chọn tham khảo"))

        lines.extend([
            "",
            "### 3. Lưu ý về mức giá ước tính ban đầu",
            "- Thời gian và mức giá trên là **ước tính ban đầu** để khách tham khảo trước khi đặt lịch; chi phí chính thức sẽ được xác nhận sau khi kỹ thuật viên kiểm tra xe trực tiếp tại xưởng.",
        ])
        return "\n".join(lines)

    return suggest_services_by_symptom
