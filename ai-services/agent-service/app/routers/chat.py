"""Chat router – POST /chat with image damage area (cm², %, px), vehicle-aware pricing & streaming."""
from __future__ import annotations
import asyncio
import logging
import uuid
from typing import Any, AsyncIterator

from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.responses import StreamingResponse
from langchain_core.messages import AIMessage, HumanMessage
from pydantic import BaseModel, Field

from app.agent.graph import build_agent_graph
from app.dependencies import get_qdrant, get_http_client, get_checkpointer
from app.config import get_settings
from app.tools.damage_analysis import (
    VehicleImageValidation,
    execute_damage_detection,
    extract_vehicle_brand_from_text,
    merge_multi_image_damage_reports,
    validate_vehicle_image,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["chat"])
settings = get_settings()

DEFAULT_IMAGE_PROMPT = (
    "Phân tích ảnh xe này, lấy ra diện tích bị hư hỏng (cm², %, px) và đưa ra đánh giá "
    "chi tiết kèm giá tiền sửa chữa tương ứng theo dòng xe."
)


def _extract_text(content: Any) -> str:
    """Normalize LangChain message content (str or list of content blocks) to str."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and "text" in item:
                parts.append(str(item["text"]))
        return "\n".join(parts)
    return str(content)


class ChatRequest(BaseModel):
    message: str = Field(default="", max_length=4000)
    session_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str | None = None
    auth_token: str | None = None
    image_url: str | None = None
    image_base64: str | None = None
    images_base64: list[str] | None = None
    image_urls: list[str] | None = None
    vehicle_brand: str | None = None
    vehicle_segment: str | None = None
    stream: bool = False


class ChatSource(BaseModel):
    title: str
    url: str
    slug: str | None = None
    category: str | None = None
    source: str | None = None


class ChatResponse(BaseModel):
    session_id: str
    response: str
    tool_calls: list[str] = []
    damage_report: dict[str, Any] | None = None
    sources: list[ChatSource] = []


class ValidateImageRequest(BaseModel):
    image_url: str | None = None
    image_base64: str | None = None


@router.post("/validate-vehicle-image", response_model=VehicleImageValidation)
async def validate_vehicle_image_endpoint(req: ValidateImageRequest):
    """Validate whether an uploaded image actually depicts an automobile/vehicle part."""
    return await validate_vehicle_image(
        image_url=req.image_url,
        image_base64=req.image_base64,
    )


@router.post("/chat", response_model=ChatResponse)
async def chat(
    req: ChatRequest,
    authorization: str | None = Header(default=None),
    qdrant=Depends(get_qdrant),
    http_client=Depends(get_http_client),
    checkpointer=Depends(get_checkpointer),
):
    """Send a message (and optional vehicle image + vehicle brand/segment) to the automotive AI agent."""
    from app.dependencies import _session_factory  # noqa: PLC0415

    # Chuẩn hóa danh sách ảnh (hỗ trợ cả 1 ảnh cũ lẫn nhiều ảnh mới, tối đa 5 ảnh)
    attached_images: list[tuple[str | None, str | None]] = []
    for b64 in (req.images_base64 or []):
        if b64 and b64.strip():
            attached_images.append((None, b64))
    for url in (req.image_urls or []):
        if url and url.strip():
            attached_images.append((url, None))
    if not attached_images and (req.image_base64 or req.image_url):
        attached_images.append((req.image_url, req.image_base64))
    attached_images = attached_images[:5]

    has_image = len(attached_images) > 0
    clean_msg = (req.message or "").strip()
    if not clean_msg and not has_image:
        raise HTTPException(
            status_code=422,
            detail="Vui lòng nhập nội dung tin nhắn hoặc đính kèm ảnh xe cần phân tích.",
        )

    user_text = clean_msg or DEFAULT_IMAGE_PROMPT
    effective_brand = (
        req.vehicle_brand.strip()
        if req.vehicle_brand and req.vehicle_brand.strip()
        else extract_vehicle_brand_from_text(clean_msg)
    )
    effective_segment = (
        req.vehicle_segment.strip()
        if req.vehicle_segment and req.vehicle_segment.strip()
        else None
    )

    effective_auth_token = (req.auth_token or authorization or "").strip() or None
    damage_capture: dict[str, Any] = {}

    # Pre-execute vehicle validation + YOLOv8 segmentation in parallel for 1 or multiple attached images
    if has_image:
        try:
            is_multi = len(attached_images) > 1

            async def _process_one(idx: int, img_url: str | None, img_b64: str | None):
                val_task = validate_vehicle_image(image_url=img_url, image_base64=img_b64)
                det_task = execute_damage_detection(
                    http_client,
                    image_url=img_url,
                    image_base64=img_b64,
                    vehicle_brand=effective_brand,
                    vehicle_segment=effective_segment,
                    auth_token=effective_auth_token,
                    skip_db_enrichment=is_multi,
                )
                val_res, (fmt_txt, rep_data) = await asyncio.gather(val_task, det_task)
                return idx, val_res, fmt_txt, rep_data

            per_results = await asyncio.gather(
                *[_process_one(i + 1, u, b) for i, (u, b) in enumerate(attached_images)]
            )

            valid_reports: list[tuple[int, dict[str, Any]]] = []
            rejected_notes: list[str] = []
            any_unclear_zero = False
            single_formatted_text = ""

            for idx, val_res, fmt_txt, rep_data in per_results:
                if rep_data is not None and rep_data.get("validation_status") == "INVALID_IMAGE":
                    rejected_notes.append(
                        f"- **Ảnh #{idx}**: Không hợp lệ ({rep_data.get('validation_message') or 'không thể giải mã'})."
                    )
                    continue
                if not val_res.is_vehicle:
                    subject = val_res.detected_subject or "đối tượng không phải ô tô"
                    rejected_notes.append(
                        f"- **Ảnh #{idx}**: Không phải ảnh xe ô tô (nhận diện là **{subject}**)."
                    )
                    continue
                if rep_data is not None:
                    valid_reports.append((idx, rep_data))
                    single_formatted_text = fmt_txt
                    if not val_res.is_clear_enough and rep_data.get("num_detections", 0) == 0:
                        any_unclear_zero = True

            if not valid_reports:
                if len(attached_images) == 1:
                    first_idx, first_val, _, first_rep = per_results[0]
                    if first_rep is not None and first_rep.get("validation_status") == "INVALID_IMAGE":
                        return ChatResponse(
                            session_id=req.session_id,
                            response=(
                                f"⚠️ **Ảnh không hợp lệ**: {first_rep.get('validation_message')}\n\n"
                                "Vui lòng chọn lại file ảnh rõ nét (định dạng JPG, PNG hoặc WEBP, kích thước tối thiểu 64×64 px, dung lượng tối đa 10MB)."
                            ),
                            tool_calls=[],
                            damage_report=None,
                        )
                    subject = first_val.detected_subject or "đối tượng không phải ô tô"
                    reason_line = f"\n- **Chi tiết**: {first_val.reason_vi}" if first_val.reason_vi else ""
                    return ChatResponse(
                        session_id=req.session_id,
                        response=(
                            f"⚠️ **Ảnh không phải xe ô tô**: Hệ thống nhận diện ảnh bạn gửi là **{subject}**, "
                            "không phải ảnh ô tô hoặc bộ phận ngoại thất xe."
                            f"{reason_line}\n\n"
                            "Vui lòng chụp rõ phần thân vỏ, cản, đèn, kính hoặc lốp xe ô tô để AI giám định hư hỏng chính xác."
                        ),
                        tool_calls=[],
                        damage_report=None,
                    )
                return ChatResponse(
                    session_id=req.session_id,
                    response=(
                        "⚠️ **Không có ảnh xe hợp lệ để phân tích**:\n"
                        + "\n".join(rejected_notes)
                        + "\n\nVui lòng gửi ảnh rõ nét chụp ngoại thất xe ô tô (JPG, PNG, WEBP)."
                    ),
                    tool_calls=[],
                    damage_report=None,
                )

            if is_multi:
                formatted_text, report_data = await merge_multi_image_damage_reports(
                    http_client,
                    valid_reports,
                    vehicle_brand=effective_brand,
                    auth_token=effective_auth_token,
                )
            else:
                report_data = valid_reports[0][1]
                formatted_text = single_formatted_text

            if rejected_notes:
                formatted_text = (
                    "⚠️ **Lưu ý ảnh bị bỏ qua**:\n"
                    + "\n".join(rejected_notes)
                    + "\n\n"
                    + formatted_text
                )

            damage_capture["report"] = report_data
            damage_capture["formatted_text"] = formatted_text
            clarity_note = ""
            if any_unclear_zero and report_data.get("num_detections", 0) == 0:
                clarity_note = (
                    "\n[LƯU Ý ĐỘ RÕ ẢNH]: Một số ảnh hơi mờ/thiếu sáng nên mô hình khó phát hiện vết trầy móp nhỏ. "
                    "Hãy khuyên khách chụp lại gần hơn ở nơi đủ sáng."
                )
            user_text += (
                f"\n\n[KẾT QUẢ PHÂN TÍCH {len(valid_reports)} ẢNH XE TỪ HỆ THỐNG YOLOv8-SEG (ĐÃ CHẠY THÀNH CÔNG)]:\n"
                f"{formatted_text}{clarity_note}\n"
                "[Hãy dựa trực tiếp vào số liệu diện tích bị hư hỏng (cm², %, px), dòng xe & hệ số giá, "
                "chiết khấu combo (nếu có), phương án khắc phục và bảng giá tiền sửa chữa tương ứng ở trên "
                "(hoặc thông báo rõ nếu không phát hiện hư hỏng nào) để trình bày câu trả lời tư vấn cho khách hàng. "
                "Không cần gọi lại công cụ analyze_vehicle_damage.]"
            )
        except Exception as exc:
            logger.warning("Pre-detection on attached image(s) failed: %s", exc)
            user_text += (
                "\n[Người dùng đã đính kèm ảnh xe. Hãy gọi công cụ analyze_vehicle_damage() không truyền tham số "
                "để lấy diện tích bị hư hỏng và báo giá sửa chữa.]"
            )

    sources_capture: list[dict[str, Any]] = []

    first_img_url, first_img_b64 = attached_images[0] if attached_images else (None, None)
    graph = build_agent_graph(
        qdrant,
        _session_factory,
        http_client,
        checkpointer=checkpointer,
        attached_image_url=first_img_url,
        attached_image_base64=first_img_b64,
        attached_vehicle_brand=effective_brand,
        attached_vehicle_segment=effective_segment,
        damage_capture=damage_capture,
        sources_capture=sources_capture,
        auth_token=effective_auth_token,
    )

    initial_state = {
        "messages": [HumanMessage(content=user_text)],
        "session_id": req.session_id,
        "user_id": req.user_id,
        "route_queue": [],
        "active_agent": None,
    }
    config = {"configurable": {"thread_id": req.session_id}}

    try:
        if req.stream:
            return StreamingResponse(
                _stream_response(graph, initial_state, config, req.session_id),
                media_type="text/event-stream",
            )

        result = await graph.ainvoke(initial_state, config=config)
        messages = result["messages"]
        final_message = messages[-1]

        current_turn_tools = []
        turn_ai_texts = []
        for m in reversed(messages):
            if isinstance(m, HumanMessage):
                break
            if hasattr(m, "name") and hasattr(m, "tool_call_id"):
                current_turn_tools.append(m.name)
            elif isinstance(m, AIMessage) and not getattr(m, "tool_calls", None):
                txt = _extract_text(m.content).strip()
                if txt:
                    turn_ai_texts.append(txt)
        current_turn_tools.reverse()
        turn_ai_texts.reverse()

        if has_image and "analyze_vehicle_damage" not in current_turn_tools and "report" in damage_capture:
            current_turn_tools.append("analyze_vehicle_damage")

        response_text = (
            "\n\n---\n\n".join(turn_ai_texts)
            if turn_ai_texts
            else _extract_text(final_message.content)
        )
        if not response_text.strip() and "formatted_text" in damage_capture:
            response_text = damage_capture["formatted_text"]

        return ChatResponse(
            session_id=req.session_id,
            response=response_text,
            tool_calls=list(dict.fromkeys(current_turn_tools)),
            damage_report=damage_capture.get("report"),
            sources=[ChatSource(**s) for s in sources_capture],
        )
    except Exception as exc:
        logger.exception("Agent invocation failed")
        if "formatted_text" in damage_capture:
            return ChatResponse(
                session_id=req.session_id,
                response=damage_capture["formatted_text"],
                tool_calls=["analyze_vehicle_damage"],
                damage_report=damage_capture.get("report"),
            )
        raise HTTPException(status_code=500, detail=str(exc)) from exc


async def _stream_response(
    graph, initial_state: dict, config: dict, session_id: str
) -> AsyncIterator[str]:
    """Yield SSE events from the agent graph."""
    yield f"data: {{\"session_id\": \"{session_id}\"}}\n\n"
    async for event in graph.astream_events(initial_state, config=config, version="v2"):
        kind = event.get("event")
        node_name = (event.get("metadata") or {}).get("langgraph_node")
        if kind == "on_chat_model_stream":
            if node_name == "router":
                continue
            chunk = event["data"]["chunk"]
            text = _extract_text(chunk.content)
            if text:
                content = text.replace("\\", "\\\\").replace('"', '\\"')
                yield f'data: {{"content": "{content}"}}\n\n'
        elif kind == "on_tool_start":
            name = event["name"]
            yield f'data: {{"tool_start": "{name}"}}\n\n'
        elif kind == "on_tool_end":
            name = event["name"]
            yield f'data: {{"tool_end": "{name}"}}\n\n'
    yield "data: [DONE]\n\n"


@router.get("/chat/{session_id}/history")
async def get_history(
    session_id: str,
    qdrant=Depends(get_qdrant),
    http_client=Depends(get_http_client),
    checkpointer=Depends(get_checkpointer),
):
    """Retrieve full conversation history for a given session_id."""
    from app.dependencies import _session_factory  # noqa: PLC0415
    graph = build_agent_graph(qdrant, _session_factory, http_client, checkpointer=checkpointer)
    config = {"configurable": {"thread_id": session_id}}
    state = await graph.aget_state(config)

    messages = state.values.get("messages", []) if state and state.values else []
    history = []
    for m in messages:
        role = "assistant"
        if isinstance(m, HumanMessage):
            role = "user"
        elif hasattr(m, "tool_call_id"):
            role = "tool"
        history.append({
            "role": role,
            "content": _extract_text(m.content),
            "tool_name": getattr(m, "name", None),
        })
    return {"session_id": session_id, "messages": history, "total": len(history)}


@router.delete("/chat/{session_id}")
async def reset_session(
    session_id: str,
    checkpointer=Depends(get_checkpointer),
):
    """Reset / clear memory for a session."""
    try:
        await checkpointer.adelete_thread(session_id)
        return {"session_id": session_id, "status": "reset", "message": "Session memory cleared."}
    except Exception as exc:
        logger.warning("Could not delete session %s: %s", session_id, exc)
        return {"session_id": session_id, "status": "cleared"}


@router.get("/health")
async def health():
    return {"status": "ok", "service": "agent-service"}
