"""Unit tests for invalid image, non-vehicle image, and 0-damage handling."""
from __future__ import annotations

import asyncio
import base64
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest

AGENT_SERVICE_DIR = Path(__file__).resolve().parents[1]

if str(AGENT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AGENT_SERVICE_DIR))

from app.tools.damage_analysis import (  # noqa: E402
    VehicleImageValidation,
    execute_damage_detection,
    format_damage_report_text,
    validate_vehicle_image,
)


class _FakeVisionLLM:
    def __init__(self, result: VehicleImageValidation):
        self._result = result

    def with_structured_output(self, schema: Any) -> "_FakeVisionLLM":
        return self

    async def ainvoke(self, messages: list[Any]) -> VehicleImageValidation:
        return self._result


def test_execute_damage_detection_handles_invalid_image_payload():
    async def _run():
        async with httpx.AsyncClient() as client:
            text, data = await execute_damage_detection(
                client,
                image_base64="not-valid-short",
            )
            assert data is not None
            assert data["validation_status"] == "INVALID_IMAGE"
            assert "không hợp lệ" in text.lower()

    asyncio.run(_run())


def test_execute_damage_detection_handles_422_from_damage_service():
    def handler(req: httpx.Request) -> httpx.Response:
        return httpx.Response(
            422,
            json={"detail": "Độ phân giải ảnh quá nhỏ (32×32 px)."},
        )

    async def _run():
        valid_b64 = base64.b64encode(b"A" * 200).decode("ascii")
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            text, data = await execute_damage_detection(
                client,
                image_base64=valid_b64,
            )
            assert data is not None
            assert data["validation_status"] == "INVALID_IMAGE"
            assert "32×32 px" in data["validation_message"]
            assert "32×32 px" in text

    asyncio.run(_run())


def test_validate_vehicle_image_rejects_non_vehicle():
    async def _run():
        valid_b64 = base64.b64encode(b"A" * 200).decode("ascii")
        fake_llm = _FakeVisionLLM(
            VehicleImageValidation(
                is_vehicle=False,
                detected_subject="con mèo đang nằm trên sofa",
                is_clear_enough=True,
                reason_vi="Ảnh chụp thú cưng, không phải xe ô tô.",
            )
        )
        res = await validate_vehicle_image(image_base64=valid_b64, vision_llm=fake_llm)
        assert res.is_vehicle is False
        assert "mèo" in res.detected_subject

    asyncio.run(_run())


def test_format_damage_report_text_when_no_damage_detected():
    out = format_damage_report_text(
        {
            "vehicle_info": "Toyota Vios",
            "num_detections": 0,
            "damages": [],
            "overall_severity": "none",
            "processing_time_ms": 42.5,
        }
    )
    assert "Không phát hiện vùng hư hỏng" in out
    assert "đặt lịch kiểm tra trực tiếp" in out
    assert "0 VNĐ" not in out
