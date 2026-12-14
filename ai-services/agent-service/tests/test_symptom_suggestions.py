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

    asyncio.run(_run())
