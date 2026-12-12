"""Secured Admin & Manager Copilot router (/api/v1/admin/*)."""
from __future__ import annotations

import logging
from typing import Any
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException
from langchain_core.messages import AIMessage, HumanMessage
from pydantic import BaseModel, Field

from app.agent.admin_graph import build_admin_agent_graph
from app.dependencies import get_checkpointer, get_http_client
from app.routers.chat import _extract_text
from app.security import AdminPrincipal, verify_admin_jwt
from app.tools.admin_ops import (
    PendingAdminAction,
    cancel_pending_admin_action,
    execute_pending_admin_action,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/admin", tags=["admin-copilot"])


def require_admin_or_manager(
    authorization: str | None = Header(default=None),
) -> AdminPrincipal:
    """FastAPI dependency enforcing signed HS256 JWT with ROLE_ADMIN or ROLE_MANAGER."""
    return verify_admin_jwt(authorization)


class AdminChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=3000)
    session_id: str = Field(default_factory=lambda: str(uuid.uuid4()))


class AdminChatResponse(BaseModel):
    session_id: str
    response: str
    tool_calls: list[str] = Field(default_factory=list)
    pending_actions: list[PendingAdminAction] = Field(default_factory=list)


class AdminActionDecisionResponse(BaseModel):
    action_id: str
    status: str
    message: str
    target_link: str | None = None


def _scoped_thread_id(principal: AdminPrincipal, session_id: str) -> str:
    """Isolate conversation checkpointer threads per authenticated user ID."""
    return f"admin:{principal.user_id}:{session_id}"


@router.post("/chat", response_model=AdminChatResponse)
async def admin_chat(
    req: AdminChatRequest,
    principal: AdminPrincipal = Depends(require_admin_or_manager),
    http_client=Depends(get_http_client),
    checkpointer=Depends(get_checkpointer),
) -> AdminChatResponse:
    """Handle an Admin/Manager operational query or propose human-confirmed actions."""
    clean_msg = req.message.strip()
    if not clean_msg:
        raise HTTPException(status_code=422, detail="Vui lòng nhập câu hỏi điều hành.")

    pending_capture: list[PendingAdminAction] = []
    graph = build_admin_agent_graph(
        http_client=http_client,
        principal=principal,
        session_id=req.session_id,
        pending_actions_capture=pending_capture,
        checkpointer=checkpointer,
    )

    thread_id = _scoped_thread_id(principal, req.session_id)
    initial_state = {
        "messages": [HumanMessage(content=clean_msg)],
        "session_id": req.session_id,
        "user_id": principal.user_id,
        "route_queue": [],
        "active_agent": "admin_agent",
    }

    try:
        result = await graph.ainvoke(
            initial_state,
            config={"configurable": {"thread_id": thread_id}},
        )
        messages = result["messages"]
        final_message = messages[-1]

        turn_tools: list[str] = []
        turn_texts: list[str] = []
        for msg in reversed(messages):
            if isinstance(msg, HumanMessage):
                break
            if hasattr(msg, "name") and hasattr(msg, "tool_call_id"):
                turn_tools.append(msg.name)
            elif isinstance(msg, AIMessage) and not getattr(msg, "tool_calls", None):
                txt = _extract_text(msg.content).strip()
                if txt:
                    turn_texts.append(txt)

        turn_tools.reverse()
        turn_texts.reverse()
        reply = "\n\n".join(turn_texts) if turn_texts else _extract_text(final_message.content)

        return AdminChatResponse(
            session_id=req.session_id,
            response=reply,
            tool_calls=list(dict.fromkeys(turn_tools)),
            pending_actions=pending_capture,
        )
    except Exception as exc:
        logger.exception("Admin Copilot invocation failed for user %s", principal.username)
        raise HTTPException(
            status_code=500,
            detail=f"Trợ lý Điều hành AI gặp lỗi xử lý: {exc}",
        ) from exc


@router.post("/actions/{action_id}/execute", response_model=AdminActionDecisionResponse)
async def confirm_admin_action(
    action_id: str,
    principal: AdminPrincipal = Depends(require_admin_or_manager),
    http_client=Depends(get_http_client),
) -> AdminActionDecisionResponse:
    """Execute a pending Admin/Manager action after explicit UI confirmation."""
    result: dict[str, Any] = await execute_pending_admin_action(
        action_id=action_id,
        principal=principal,
        http_client=http_client,
    )
    return AdminActionDecisionResponse(**result)


@router.post("/actions/{action_id}/cancel", response_model=AdminActionDecisionResponse)
async def reject_admin_action(
    action_id: str,
    principal: AdminPrincipal = Depends(require_admin_or_manager),
) -> AdminActionDecisionResponse:
    """Cancel a pending Admin/Manager action proposal."""
    result = cancel_pending_admin_action(action_id=action_id, principal=principal)
    return AdminActionDecisionResponse(**result)


@router.delete("/chat/{session_id}")
async def reset_admin_session(
    session_id: str,
    principal: AdminPrincipal = Depends(require_admin_or_manager),
    checkpointer=Depends(get_checkpointer),
) -> dict[str, str]:
    """Clear conversation history for the caller's scoped admin session."""
    thread_id = _scoped_thread_id(principal, session_id)
    try:
        await checkpointer.adelete_thread(thread_id)
    except Exception as exc:
        logger.warning("Could not delete admin session %s: %s", thread_id, exc)
    return {"session_id": session_id, "status": "reset"}
