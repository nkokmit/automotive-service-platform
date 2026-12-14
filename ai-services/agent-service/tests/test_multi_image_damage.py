"""Unit tests for multi-image damage report merging & deduplicated DB pricing."""
from __future__ import annotations

import asyncio
import httpx

from app.tools.damage_analysis import merge_multi_image_damage_reports


def test_merge_multi_image_damage_reports_combines_and_deduplicates_services():
    async def _run():
        services_payload = {
            "code": 0,
            "result": {
                "items": [
                    {
                        "id": "a7100000-0000-4000-8000-000000000043",
                        "code": "GO_MOP_THAN_VO",
                        "name": "Gò và phục hồi chi tiết thân vỏ",
                        "categoryName": "Đồng sơn và thân vỏ",
                        "baseLaborPrice": 2500000,
                        "duration_minutes": 360,
                        "isActive": True,
                    },
                    {
                        "id": "a7100000-0000-4000-8000-000000000076",
                        "code": "THAY_LOP_MOI",
                        "name": "Thay mới lốp ô tô (1 bánh) & cân bằng động",
                        "categoryName": "Sửa chữa gầm và lái",
                        "baseLaborPrice": 1800000,
                        "duration_minutes": 60,
                        "isActive": True,
                    },
                ]
            },
        }

        def handler(request: httpx.Request) -> httpx.Response:
            if request.url.path == "/api/services":
                return httpx.Response(200, json=services_payload)
            if request.url.path.endswith("/a7100000-0000-4000-8000-000000000043/quote"):
                return httpx.Response(
                    200,
                    json={"code": 0, "result": {"unitPrice": 3250000, "durationMinutes": 390, "pricingSource": "EXACT"}},
                )
            if request.url.path.endswith("/a7100000-0000-4000-8000-000000000076/quote"):
                return httpx.Response(
                    200,
                    json={"code": 0, "result": {"unitPrice": 2340000, "durationMinutes": 60, "pricingSource": "EXACT"}},
                )
            return httpx.Response(404)

        img1 = {
            "num_detections": 1,
            "overall_severity": "medium",
            "vehicle_info": "Mazda CX-5",
            "total_estimated_area_cm2": 120.5,
            "total_estimated_cost_vnd": 3000000,
            "annotated_image_base64": "IMG1_B64",
            "damages": [{"class_name": "dent", "severity": "medium", "confidence": 0.9}],
        }
        img2 = {
            "num_detections": 2,
            "overall_severity": "high",
            "vehicle_info": "Mazda CX-5",
            "total_estimated_area_cm2": 210.0,
            "total_estimated_cost_vnd": 2500000,
            "annotated_image_base64": "IMG2_B64",
            "damages": [
                {"class_name": "dent", "severity": "low", "confidence": 0.8},
                {"class_name": "tire flat", "severity": "high", "confidence": 0.92},
            ],
        }

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            text, merged = await merge_multi_image_damage_reports(
                client, [(1, img1), (2, img2)], vehicle_brand="Mazda CX-5"
            )

        assert merged["image_count"] == 2
        assert len(merged["image_results"]) == 2
        assert merged["num_detections"] == 3
        assert merged["overall_severity"] == "high"
        assert merged["damages"][0]["image_index"] == 1
        assert merged["damages"][2]["image_index"] == 2
        # Deduplicated: only 2 services (dent + tire flat), NOT 3
        assert len(merged["recommended_items"]) == 2
        assert merged["db_reference_total_vnd"] == 3250000 + 2340000
        assert "2 ẢNH" in text
        assert "[Ảnh #1]" in text
        assert "[Ảnh #2]" in text

    asyncio.run(_run())
