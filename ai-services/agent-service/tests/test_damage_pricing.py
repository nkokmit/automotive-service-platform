"""Unit tests for DB-backed damage service mapping & vehicle brand/model pricing."""
from __future__ import annotations

import asyncio
import pytest
import httpx

from app.tools.damage_analysis import (
    enrich_damage_report_with_db_pricing,
    format_damage_report_text,
    parse_brand_model,
)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("Toyota Vios", ("TOYOTA", "VIOS")),
        ("Mercedes C200", ("MERCEDES-BENZ", "C200")),
        ("Mercedes-Benz GLC", ("MERCEDES-BENZ", "GLC")),
        ("Mazda CX5", ("MAZDA", "CX-5")),
        ("Hyundai Grand i10", ("HYUNDAI", "GRAND I10")),
        ("VinFast VF 8", ("VINFAST", "VF8")),
        ("Honda", ("HONDA", None)),
        ("Xe phổ thông (Mặc định)", (None, None)),
        (None, (None, None)),
    ],
)
def test_parse_brand_model(raw, expected):
    assert parse_brand_model(raw) == expected


def test_enrich_damage_report_with_db_pricing_exact_and_brand():
    async def _run():
        services_payload = {
            "code": 0,
            "message": "Success",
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
                        "id": "a7100000-0000-4000-8000-000000000040",
                        "code": "SUA_VET_XUOC",
                        "name": "Sơn sửa vết trầy xước thân xe",
                        "categoryName": "Đồng sơn và thân vỏ",
                        "baseLaborPrice": 1800000,
                        "duration_minutes": 240,
                        "isActive": True,
                    },
                ]
            },
        }

        def handler(request: httpx.Request) -> httpx.Response:
            if request.url.path == "/api/services":
                return httpx.Response(200, json=services_payload)
            if request.url.path.endswith("/a7100000-0000-4000-8000-000000000043/quote"):
                assert request.url.params.get("brand") == "MERCEDES-BENZ"
                assert request.url.params.get("model") == "C200"
                return httpx.Response(
                    200,
                    json={
                        "code": 0,
                        "result": {
                            "serviceId": "a7100000-0000-4000-8000-000000000043",
                            "unitPrice": 5250000,
                            "durationMinutes": 435,
                            "pricingSource": "EXACT",
                        },
                    },
                )
            if request.url.path.endswith("/a7100000-0000-4000-8000-000000000040/quote"):
                return httpx.Response(
                    200,
                    json={
                        "code": 0,
                        "result": {
                            "serviceId": "a7100000-0000-4000-8000-000000000040",
                            "unitPrice": 3780000,
                            "durationMinutes": 285,
                            "pricingSource": "EXACT",
                        },
                    },
                )
            return httpx.Response(404)

        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport) as client:
            report = {
                "num_detections": 2,
                "overall_severity": "medium",
                "vehicle_info": "Mercedes C200",
                "damages": [
                    {"class_name": "dent", "severity": "medium", "confidence": 0.9},
                    {"class_name": "scratch", "severity": "medium", "confidence": 0.85},
                ],
                "recommended_items": [],
            }
            enriched = await enrich_damage_report_with_db_pricing(
                client, report, vehicle_brand="Mercedes C200"
            )

        assert enriched["db_pricing_applied"] is True
        assert enriched["db_reference_total_vnd"] == 5250000 + 3780000
        assert len(enriched["recommended_items"]) == 2
        ids = {item["id"] for item in enriched["recommended_items"]}
        assert ids == {
            "a7100000-0000-4000-8000-000000000043",
            "a7100000-0000-4000-8000-000000000040",
        }
        text = format_damage_report_text(enriched)
        assert "5.250.000 VNĐ" in text
        assert "Tổng giá dịch vụ tham khảo theo bảng giá DB" in text
        assert "tier_pricing_options" in enriched
        assert "dent" in enriched["tier_pricing_options"]
        assert "### 1. Triệu chứng / tình trạng nhận diện trực tiếp từ hình ảnh" in text
        assert "### 2. Dịch vụ đề xuất đặt lịch ban đầu" in text
        assert "### 3. Lưu ý về mức giá ước tính ban đầu" in text
        assert "[Khớp trực tiếp với ảnh]" in text
        assert "Bảng giá tham khảo theo từng tình trạng" not in text

    asyncio.run(_run())
