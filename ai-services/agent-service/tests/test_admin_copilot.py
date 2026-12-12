"""Unit tests for Admin & Manager Copilot security, RBAC, analytics, alerts, and confirmed actions."""
from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import sys
import time
from pathlib import Path
from typing import Any

from fastapi import HTTPException
import httpx
import pytest

AGENT_SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(AGENT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AGENT_SERVICE_DIR))

from app.security import verify_admin_jwt  # noqa: E402
from app.tools.admin_ops import (  # noqa: E402
    PendingAdminAction,
    cancel_pending_admin_action,
    execute_pending_admin_action,
    make_admin_tools,
)

TEST_SECRET_BYTES = b"0123456789abcdef0123456789abcdef0123456789abcdef"
TEST_SECRET_B64 = base64.b64encode(TEST_SECRET_BYTES).decode("ascii")


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _mint_jwt(
    *,
    sub: str = "manager01",
    user_id: str = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    full_name: str = "Quản Lý Xưởng",
    authorities: list[str],
    exp_offset_sec: int = 3600,
    secret_bytes: bytes = TEST_SECRET_BYTES,
) -> str:
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}).encode("utf-8"))
    payload = _b64url(
        json.dumps(
            {
                "sub": sub,
                "userId": user_id,
                "fullName": full_name,
                "authorities": authorities,
                "exp": int(time.time()) + exp_offset_sec,
            }
        ).encode("utf-8")
    )
    sig = _b64url(hmac.new(secret_bytes, f"{header}.{payload}".encode("ascii"), hashlib.sha256).digest())
    return f"{header}.{payload}.{sig}"


def test_jwt_verification_and_role_enforcement():
    # 1. Valid MANAGER token succeeds
    mgr_tok = _mint_jwt(authorities=["ROLE_MANAGER", "BOOKING_READ", "WORK_ORDER_READ"])
    principal = verify_admin_jwt(f"Bearer {mgr_tok}", jwt_secret_override=TEST_SECRET_B64)
    assert principal.is_manager is True
    assert principal.has_authority("BOOKING_READ")

    # 2. Tampered signature -> 401
    bad_tok = mgr_tok[:-4] + "XXXX"
    with pytest.raises(HTTPException) as exc_sig:
        verify_admin_jwt(f"Bearer {bad_tok}", jwt_secret_override=TEST_SECRET_B64)
    assert exc_sig.value.status_code == 401

    # 3. Expired token -> 401
    exp_tok = _mint_jwt(authorities=["ROLE_ADMIN"], exp_offset_sec=-10)
    with pytest.raises(HTTPException) as exc_exp:
        verify_admin_jwt(f"Bearer {exp_tok}", jwt_secret_override=TEST_SECRET_B64)
    assert exc_exp.value.status_code == 401

    # 4. Valid CUSTOMER or MECHANIC token -> 403 Forbidden
    for non_mgmt_role in ("ROLE_CUSTOMER", "ROLE_MECHANIC", "ROLE_SERVICE_ADVISOR"):
        tok = _mint_jwt(authorities=[non_mgmt_role, "WORK_ORDER_READ"])
        with pytest.raises(HTTPException) as exc_role:
            verify_admin_jwt(f"Bearer {tok}", jwt_secret_override=TEST_SECRET_B64)
        assert exc_role.value.status_code == 403


def test_admin_briefing_alerts_and_two_step_confirmed_actions():
    write_calls: list[tuple[str, str, Any]] = []

    def handler(req: httpx.Request) -> httpx.Response:
        path = req.url.path
        if req.method in ("POST", "PATCH", "PUT", "DELETE"):
            body = json.loads(req.content.decode("utf-8")) if req.content else {}
            write_calls.append((req.method, path, body))

        if path == "/api/staff/bookings":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "result": {
                        "items": [
                            {
                                "id": "b1",
                                "status": "CONFIRMED",
                                "licensePlateSnapshot": "30A-222.22",
                                "startAt": "2026-01-01T01:00:00Z",
                            }
                        ]
                    },
                },
            )
        if path == "/api/work-orders":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "result": {
                        "items": [
                            {
                                "id": "wo-1",
                                "code": "WO-001",
                                "status": "IN_PROGRESS",
                                "createdAt": "2026-12-09T02:00:00Z",
                            },
                            {
                                "id": "wo-2",
                                "code": "WO-002",
                                "status": "PENDING_APPROVAL",
                                "createdAt": "2026-12-09T01:00:00Z",
                            },
                        ]
                    },
                },
            )
        if path == "/api/work-orders/wo-1/estimates":
            return httpx.Response(200, json={"code": 0, "result": [{"id": "est-1"}]})
        if path == "/api/estimates/est-1":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "result": {
                        "id": "est-1",
                        "serviceLines": [
                            {"id": "line-1", "snapshotName": "Thay má phanh", "status": "APPROVED"}
                        ],
                    },
                },
            )
        if path == "/api/work-order-service-lines/line-1/assign" and req.method == "PATCH":
            return httpx.Response(200, json={"code": 0, "result": {"id": "line-1"}})
        if path == "/api/staff":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "result": {
                        "items": [
                            {
                                "id": "tech-1",
                                "employeeCode": "KTV-01",
                                "fullName": "Trần Minh Tuấn",
                                "isMechanic": True,
                            }
                        ]
                    },
                },
            )
        if path == "/api/invoices":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "result": {
                        "items": [
                            {
                                "code": "INV-001",
                                "status": "PARTIALLY_PAID",
                                "grandTotal": 1000000,
                                "paidAmount": 400000,
                                "createdAt": "2026-12-10T01:00:00Z",
                            }
                        ]
                    },
                },
            )
        if path == "/api/parts":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "result": {
                        "items": [
                            {
                                "id": "part-1",
                                "sku": "OIL-5W30",
                                "name": "Dầu động cơ 5W30",
                                "unit": "can",
                                "onHandQuantity": 2,
                                "availableQuantity": 2,
                                "minStockLevel": 10,
                                "sellingPrice": 500000,
                            }
                        ]
                    },
                },
            )
        if path == "/api/suppliers":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "result": {"items": [{"id": "sup-1", "code": "NCC-01", "name": "Phụ Tùng Việt"}]},
                },
            )
        if path == "/api/purchase-orders" and req.method == "POST":
            return httpx.Response(201, json={"code": 0, "result": {"id": "po-1", "code": "PO-DRAFT-01"}})
        if path == "/api/news-categories/all":
            return httpx.Response(
                200,
                json={"code": 0, "result": [{"id": "cat-1", "code": "KHUYENMAI", "name": "Khuyến mãi"}]},
            )
        if path == "/api/news-articles" and req.method == "POST":
            body = json.loads(req.content.decode("utf-8"))
            assert body["status"] == "DRAFT"
            return httpx.Response(201, json={"code": 0, "result": {"id": "news-1"}})

        return httpx.Response(200, json={"code": 0, "result": []})

    async def _run():
        admin_tok = _mint_jwt(
            sub="admin",
            user_id="11111111-1111-1111-1111-111111111111",
            authorities=[
                "ROLE_ADMIN",
                "BOOKING_READ",
                "WORK_ORDER_READ",
                "ESTIMATE_READ",
                "INVOICE_READ",
                "PART_READ",
                "SUPPLIER_READ",
                "STAFF_READ",
                "STAFF_SCHEDULE_READ",
                "SERVICE_LINE_ASSIGN",
                "PURCHASE_ORDER_WRITE",
                "NEWS_ARTICLE_WRITE",
            ],
        )
        other_mgr_tok = _mint_jwt(
            sub="mgr2",
            user_id="22222222-2222-2222-2222-222222222222",
            authorities=["ROLE_MANAGER", "SERVICE_LINE_ASSIGN"],
        )
        principal = verify_admin_jwt(f"Bearer {admin_tok}", jwt_secret_override=TEST_SECRET_B64)
        other_principal = verify_admin_jwt(f"Bearer {other_mgr_tok}", jwt_secret_override=TEST_SECRET_B64)

        pending: list[PendingAdminAction] = []
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            tools = {
                t.name: t
                for t in make_admin_tools(client, principal, "sess-admin", pending)
            }

            # Group 1: Briefing
            briefing = await tools["get_workshop_briefing"].ainvoke({"date": "2026-12-10"})
            assert "600.000 VNĐ" in briefing
            assert "PENDING_APPROVAL" in briefing

            # Group 2: Bottlenecks & Low Stock
            alerts = await tools["detect_operational_bottlenecks"].ainvoke({"stale_hours": 1})
            assert "30A-222.22" in alerts
            assert "WO-002" in alerts

            stock = await tools["check_low_stock_alerts"].ainvoke({})
            assert "OIL-5W30" in stock

            # Group 3: Proposals MUST NOT execute writes yet!
            await tools["propose_technician_assignment"].ainvoke({"work_order_query": "WO-001"})
            await tools["propose_draft_purchase_order"].ainvoke({})
            await tools["propose_draft_news_article"].ainvoke(
                {
                    "title": "Ưu đãi bảo dưỡng cuối năm",
                    "summary": "Giảm 15% gói bảo dưỡng tổng quát tại AutoCare.",
                    "content_html": "<p>Chi tiết chương trình ưu đãi cuối năm dành cho mọi dòng xe.</p>",
                    "category_hint": "Khuyến mãi",
                }
            )
            assert len(pending) == 3
            assert len(write_calls) == 0  # Zero unconfirmed mutations!

            # Cross-user hijack protection -> 403
            with pytest.raises(HTTPException) as hijack_exc:
                await execute_pending_admin_action(pending[0].action_id, other_principal, client)
            assert hijack_exc.value.status_code == 403
            assert len(write_calls) == 0

            # Owner confirms action 0 (Assign Tech) & action 1 (Draft PO)
            res0 = await execute_pending_admin_action(pending[0].action_id, principal, client)
            assert res0["status"] == "EXECUTED"
            res1 = await execute_pending_admin_action(pending[1].action_id, principal, client)
            assert "PO-DRAFT-01" in res1["message"]

            # Replay protection -> 409 Conflict
            with pytest.raises(HTTPException) as replay_exc:
                await execute_pending_admin_action(pending[0].action_id, principal, client)
            assert replay_exc.value.status_code == 409

            # Cancel action 2 (Draft News) -> never hits backend POST
            res2 = cancel_pending_admin_action(pending[2].action_id, principal)
            assert res2["status"] == "CANCELLED"
            assert len(write_calls) == 2

    asyncio.run(_run())
