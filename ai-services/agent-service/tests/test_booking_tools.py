"""Unit tests for booking-service & inventory-service tools."""
from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

import httpx

AGENT_SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(AGENT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AGENT_SERVICE_DIR))

from app.tools.booking import make_booking_tools  # noqa: E402

SERVICE_UUID = "11111111-1111-1111-1111-111111111111"
BOOKING_UUID = "22222222-2222-2222-2222-222222222222"


def _make_mock_client(calls: list[tuple[str, str, dict, str | None]]):
    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(
            (
                request.method,
                request.url.path,
                dict(request.url.params.multi_items()),
                request.headers.get("authorization"),
            )
        )
        if request.url.path == "/api/services":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "message": "OK",
                    "result": {
                        "items": [
                            {
                                "id": SERVICE_UUID,
                                "name": "Thay dầu nhớt",
                                "duration_minutes": 30,
                                "baseLaborPrice": 350000,
                            }
                        ]
                    },
                },
            )
        if request.url.path == "/api/bookings/availability":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "message": "OK",
                    "result": [
                        {
                            "startAt": "2026-11-18T02:00:00Z",
                            "endAt": "2026-11-18T02:30:00Z",
                        }
                    ],
                },
            )
        if request.url.path == "/api/bookings" and request.method == "POST":
            body = json.loads(request.content.decode("utf-8"))
            assert body["startAt"] == "2026-11-18T02:00:00Z"
            assert body["serviceIds"] == [SERVICE_UUID]
            assert body["licensePlate"] == "51H-123.45"
            assert body["customerNote"] == "Kiểm tra thêm phanh"
            return httpx.Response(
                201,
                json={
                    "code": 0,
                    "message": "Tạo lịch hẹn thành công",
                    "result": {
                        "id": BOOKING_UUID,
                        "licensePlateSnapshot": "51H-123.45",
                        "startAt": "2026-11-18T02:00:00Z",
                        "endAt": "2026-11-18T02:30:00Z",
                        "status": "CONFIRMED",
                        "services": [{"serviceNameSnapshot": "Thay dầu nhớt"}],
                    },
                },
            )
        if request.url.path == "/api/bookings/me":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "message": "OK",
                    "result": [
                        {
                            "id": BOOKING_UUID,
                            "licensePlateSnapshot": "51H-123.45",
                            "startAt": "2026-11-18T02:00:00Z",
                            "status": "CONFIRMED",
                            "services": [{"serviceNameSnapshot": "Thay dầu nhớt"}],
                        }
                    ],
                },
            )
        if request.url.path == f"/api/bookings/{BOOKING_UUID}/cancel":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "message": "Hủy lịch hẹn thành công",
                    "result": {"id": BOOKING_UUID, "status": "CANCELLED"},
                },
            )
        if request.url.path == f"/api/bookings/{BOOKING_UUID}/reschedule" and request.method == "PATCH":
            body = json.loads(request.content.decode("utf-8"))
            assert body["startAt"] == "2026-11-19T07:00:00Z"
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "message": "Đổi lịch hẹn thành công",
                    "result": {
                        "id": BOOKING_UUID,
                        "startAt": "2026-11-19T07:00:00Z",
                        "status": "CONFIRMED",
                    },
                },
            )
        return httpx.Response(404, json={"code": 9999, "message": "Not found"})

    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_booking_tools_end_to_end_with_service_name_resolution():
    async def _run():
        calls: list[tuple[str, str, dict, str | None]] = []
        async with _make_mock_client(calls) as client:
            (
                list_services,
                check_slots,
                create_booking,
                get_my_bookings,
                cancel_booking,
                reschedule_booking,
            ) = make_booking_tools(client, auth_token="Bearer test-jwt-token")

            svc_out = await list_services.ainvoke({"keyword": "dầu"})
            assert "Thay dầu nhớt" in svc_out
            assert SERVICE_UUID in svc_out

            slots_out = await check_slots.ainvoke(
                {"date": "2026-11-18", "service_names": ["Thay dầu"]}
            )
            assert "09:00–09:30" in slots_out

            book_out = await create_booking.ainvoke(
                {
                    "date": "2026-11-18",
                    "time_slot": "09:00",
                    "license_plate": "51H-123.45",
                    "service_ids": [SERVICE_UUID],
                    "notes": "Kiểm tra thêm phanh",
                }
            )
            assert BOOKING_UUID in book_out
            assert "CONFIRMED" in book_out
            assert "09:00 ngày 18/11/2026" in book_out

            mine_out = await get_my_bookings.ainvoke({})
            assert BOOKING_UUID in mine_out

            resched_out = await reschedule_booking.ainvoke(
                {"booking_id": BOOKING_UUID, "date": "2026-11-19", "time_slot": "14:00"}
            )
            assert "14:00 ngày 19/11/2026" in resched_out
            assert "CONFIRMED" in resched_out

            cancel_out = await cancel_booking.ainvoke(
                {"booking_id": BOOKING_UUID, "reason": "Đổi kế hoạch"}
            )
            assert "CANCELLED" in cancel_out

        assert all(auth == "Bearer test-jwt-token" for _, _, _, auth in calls)

    asyncio.run(_run())


def test_list_garage_services_is_public_without_auth_token():
    async def _run():
        calls: list[tuple[str, str, dict, str | None]] = []
        async with _make_mock_client(calls) as client:
            list_services, *_ = make_booking_tools(client, auth_token=None)
            svc_out = await list_services.ainvoke({})
            assert "Thay dầu nhớt" in svc_out
            assert SERVICE_UUID in svc_out
        assert calls[0][1] == "/api/services"
        assert calls[0][3] is None

    asyncio.run(_run())


def test_booking_tools_require_auth_token():
    async def _run():
        async with httpx.AsyncClient() as client:
            _, check_slots, create_booking, get_my_bookings, cancel_booking, reschedule_booking = (
                make_booking_tools(client, auth_token=None)
            )
            for res in [
                await check_slots.ainvoke({"date": "2026-11-18", "service_ids": [SERVICE_UUID]}),
                await create_booking.ainvoke(
                    {
                        "date": "2026-11-18",
                        "time_slot": "09:00",
                        "license_plate": "51H-123.45",
                        "service_ids": [SERVICE_UUID],
                    }
                ),
                await get_my_bookings.ainvoke({}),
                await cancel_booking.ainvoke({"booking_id": BOOKING_UUID}),
                await reschedule_booking.ainvoke(
                    {"booking_id": BOOKING_UUID, "date": "2026-11-19", "time_slot": "14:00"}
                ),
            ]:
                assert "đăng nhập" in res

    asyncio.run(_run())
