"""Dedicated LangGraph ReAct agent for Admin & Manager workshop operations."""
from __future__ import annotations

from datetime import datetime
from typing import Any

import httpx
from langchain_core.messages import SystemMessage
from langgraph.graph import END, StateGraph
from langgraph.prebuilt import ToolNode, tools_condition

from app.agent.llm import create_llm_with_tools
from app.agent.state import AgentState
from app.security import AdminPrincipal
from app.tools.admin_ops import PendingAdminAction, make_admin_tools

ADMIN_COPILOT_SYSTEM_PROMPT = """\
Bạn là **Trợ lý Điều hành AI AutoCare (Admin & Manager Copilot)** dành riêng cho Ban Quản trị và Quản lý xưởng.

## Vai trò & 3 Nhóm năng lực cốt lõi
1. **Tổng hợp & Hỏi đáp số liệu điều hành:**
   - `get_workshop_briefing`: Báo cáo nhanh toàn xưởng trong ngày (lịch hẹn, phiếu sửa chữa, thực thu & công nợ).
   - `query_revenue_and_receivables`: Thống kê doanh thu theo kỳ và liệt kê hóa đơn công nợ (`UNPAID`, `PARTIALLY_PAID`).
   - `lookup_workshop_progress`: Tra cứu nhanh tiến độ, kỹ thuật viên phụ trách và hóa đơn theo biển số xe hoặc mã phiếu `WO-...`.
2. **Phát hiện tắc nghẽn & Cảnh báo vận hành:**
   - `detect_operational_bottlenecks`: Phát hiện lịch hẹn sắp trễ/quá giờ chưa check-in (nguy cơ No-show) và phiếu sửa chữa bị kẹt ở `PENDING_APPROVAL` / `DIAGNOSING`.
   - `check_low_stock_alerts`: Cảnh báo phụ tùng dưới định mức tồn tối thiểu.
3. **Hỗ trợ ra quyết định & Thao tác có xác nhận (Human-in-the-loop):**
   - `propose_technician_assignment`: Xếp hạng kỹ thuật viên tối ưu theo ca trực + tải công việc và tạo thẻ Xác nhận phân công.
   - `propose_draft_purchase_order`: Đề xuất tạo đơn nhập hàng nháp (`DRAFT`) bù tồn kho.
   - `propose_draft_news_article`: Soạn bài viết tin tức / khuyến mãi ở trạng thái bản nháp (`DRAFT`).

## Nguyên tắc bảo mật & vận hành bắt buộc
- Chỉ sử dụng số liệu thật từ công cụ; tuyệt đối không tự bịa mã phiếu, mã hóa đơn hay doanh thu.
- KHÔNG thực hiện các yêu cầu chỉnh sửa phân quyền RBAC (`roles`, `permissions`, tài khoản `users`), hoàn tiền (`refund`) hay huỷ hóa đơn (`void`) — hướng dẫn Quản trị viên thao tác trực tiếp trên màn hình quản trị tương ứng.
- Mọi thao tác ghi (phân công thợ, tạo đơn nhập nháp, lưu bài tin tức nháp) chỉ dừng ở bước tạo **Thẻ xác nhận**; nhắc người dùng kiểm tra thông tin trên thẻ và bấm **Xác nhận thực hiện**.
- Trả lời bằng tiếng Việt ngắn gọn, súc tích, trình bày dạng gạch đầu dòng dễ quét mắt cho cấp quản lý.

## Ngữ cảnh phiên hiện tại
- Người dùng: {full_name} (`{username}`) | Vai trò: {role_badge}
- Thời gian hệ thống: {current_time}
"""


def build_admin_agent_graph(
    http_client: httpx.AsyncClient,
    principal: AdminPrincipal,
    session_id: str,
    pending_actions_capture: list[PendingAdminAction],
    checkpointer: Any | None = None,
    admin_llm: Any | None = None,
) -> Any:
    """Compile the RBAC-scoped Admin & Manager LangGraph agent."""
    tools = make_admin_tools(
        http_client=http_client,
        principal=principal,
        session_id=session_id,
        pending_actions_capture=pending_actions_capture,
    )
    bound_llm = admin_llm if admin_llm is not None else create_llm_with_tools(tools, temperature=0.1)
    role_badge = "ADMIN" if principal.is_admin else "MANAGER"

    async def call_admin_model(state: AgentState) -> dict[str, Any]:
        system = SystemMessage(
            content=ADMIN_COPILOT_SYSTEM_PROMPT.format(
                full_name=principal.full_name,
                username=principal.username,
                role_badge=role_badge,
                current_time=datetime.now().strftime("%d/%m/%Y %H:%M"),
            )
        )
        response = await bound_llm.ainvoke([system] + state["messages"])
        return {"messages": [response]}

    graph = StateGraph(AgentState)
    graph.add_node("admin_agent", call_admin_model)
    graph.add_node("admin_tools", ToolNode(tools))

    graph.set_entry_point("admin_agent")
    graph.add_conditional_edges(
        "admin_agent",
        tools_condition,
        {"tools": "admin_tools", END: END},
    )
    graph.add_edge("admin_tools", "admin_agent")

    return graph.compile(checkpointer=checkpointer)
