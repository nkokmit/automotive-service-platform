"""Unit tests for symptom -> suggested services AI tool."""
from __future__ import annotations

import asyncio
import httpx

from app.tools.symptoms import make_symptom_suggestion_tool


def test_suggest_services_by_symptom_formats_recommended_and_optional():
    async def _run():
        def handler(request: httpx.Request) -> httpx.Response:
            assert request.url.path == "/api/symptoms/suggest-services"
            assert request.url.params.get("keyword") == "phanh kêu rít"
            assert request.url.params.get("brand") == "TOYOTA"
            assert request.url.params.get("model") == "VIOS"
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "result": [
                        {
                            "serviceId": "a7100000-0000-4000-8000-000000000008",
                            "serviceCode": "KIEM_TRA_PHANH",
                            "serviceName": "Chẩn đoán tiếng kêu và lỗi phanh",
                            "categoryName": "Chẩn đoán và kiểm tra",
                            "suggestionType": "RECOMMENDED",
                            "priority": 1,
                            "reason": "Nên kiểm tra cụm phanh trước khi thay thế.",
                            "unitPrice": 200000,
                            "durationMinutes": 45,
                            "pricingSource": "BASE",
                        },
                        {
                            "serviceId": "a7100000-0000-4000-8000-000000000020",
                            "serviceCode": "THAY_MA_PHANH",
                            "serviceName": "Thay má phanh trước hoặc sau",
                            "categoryName": "Sửa chữa hệ thống phanh",
                            "suggestionType": "OPTIONAL",
                            "priority": 3,
                            "reason": "Áp dụng nếu má phanh mòn quá giới hạn.",
                            "unitPrice": 450000,
                            "durationMinutes": 90,
                            "pricingSource": "EXACT",
                        },
                    ],
                },
            )

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            tool = make_symptom_suggestion_tool(client)
            out = await tool.ainvoke(
                {"symptom_query": "phanh kêu rít", "vehicle_brand": "Toyota Vios"}
            )

        assert "Khuyên kiểm tra trước" in out
        assert "Tùy chọn tham khảo" in out
        assert "Chẩn đoán tiếng kêu và lỗi phanh" in out
        assert "450.000 VNĐ" in out
        assert "Giá DB theo xe" in out
        assert "### 1. Triệu chứng / tình trạng nhận diện" in out
        assert "### 2. Dịch vụ đề xuất đặt lịch ban đầu" in out
        assert "### 3. Lưu ý về mức giá ước tính ban đầu" in out

    asyncio.run(_run())


def test_strict_symptom_matching_blocks_cross_category_and_heavy_overhaul_on_general_query():
    """Vague query 'điều hòa không ổn, tôi cần đặt lịch' must NOT leak into MOP_THAN_VO ('cần' != 'cấn')
    and must NOT list heavy compressor overhaul SUA_MAY_NEN_DIEU_HOA alongside basic inspection.
    """
    from app.tools.symptoms import filter_non_contradictory_suggestions, is_symptom_strictly_relevant

    q = "điều hòa không ổn, tôi cần đặt lịch"
    assert is_symptom_strictly_relevant("DIEU_HOA_KHONG_MAT", q) is True
    assert is_symptom_strictly_relevant("MOP_THAN_VO", q) is False
    assert is_symptom_strictly_relevant("KEU_GAM_LECH_LAI", q) is False
    assert is_symptom_strictly_relevant("TRAY_XUOC_SON", q) is False

    raw = [
        {
            "serviceCode": "KIEM_TRA_DIEU_HOA",
            "serviceName": "Kiểm tra điều hòa",
            "suggestionType": "RECOMMENDED",
            "symptomCode": "DIEU_HOA_KHONG_MAT",
        },
        {
            "serviceCode": "THAY_LOC_GIO_DIEU_HOA",
            "serviceName": "Thay lọc gió điều hòa",
            "suggestionType": "OPTIONAL",
            "symptomCode": "DIEU_HOA_KHONG_MAT",
        },
        {
            "serviceCode": "SUA_MAY_NEN_DIEU_HOA",
            "serviceName": "Sửa máy nén điều hòa",
            "suggestionType": "OPTIONAL",
            "symptomCode": "DIEU_HOA_KHONG_MAT",
        },
        {
            "serviceCode": "GO_MOP_KHONG_SON",
            "serviceName": "Gò móp PDR",
            "suggestionType": "RECOMMENDED",
            "symptomCode": "MOP_THAN_VO",
        },
    ]
    filtered = filter_non_contradictory_suggestions(raw, q)
    codes = [it["serviceCode"] for it in filtered]
    assert "KIEM_TRA_DIEU_HOA" in codes
    assert "THAY_LOC_GIO_DIEU_HOA" in codes
    assert "SUA_MAY_NEN_DIEU_HOA" not in codes
    assert "GO_MOP_KHONG_SON" not in codes


def test_severe_tire_query_allows_replacement_and_drops_contradictory_light_patch():
    """Explicit severe query 'lốp bị rách hông nổ lốp' keeps THAY_LOP_MOI and drops light VA_DAP_LOP."""
    from app.tools.symptoms import filter_non_contradictory_suggestions

    raw = [
        {
            "serviceCode": "VA_DAP_LOP",
            "suggestionType": "RECOMMENDED",
            "symptomCode": "XEP_NO_LOP",
        },
        {
            "serviceCode": "THAY_LOP_DU_PHONG",
            "suggestionType": "OPTIONAL",
            "symptomCode": "XEP_NO_LOP",
        },
        {
            "serviceCode": "THAY_LOP_MOI",
            "suggestionType": "OPTIONAL",
            "symptomCode": "XEP_NO_LOP",
        },
    ]
    filtered_vague = filter_non_contradictory_suggestions(raw, "lốp có vấn đề")
    assert [it["serviceCode"] for it in filtered_vague] == ["VA_DAP_LOP", "THAY_LOP_DU_PHONG"]

    filtered_severe = filter_non_contradictory_suggestions(raw, "lốp bị rách hông nặng")
    severe_codes = [it["serviceCode"] for it in filtered_severe]
    assert "THAY_LOP_MOI" in severe_codes
    assert "VA_DAP_LOP" not in severe_codes
