"""Damage detection router with pixel/cm2 segmentation area, vehicle-aware pricing & annotated visualization."""
from __future__ import annotations
import base64
import binascii
import hashlib
import logging
import time

import cv2
import httpx
import numpy as np
from fastapi import APIRouter, Depends, Form, HTTPException, UploadFile, File
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response

from app.config import get_settings
from app.models.yolo_onnx import (
    YoloOnnxDetector,
    _compute_overall_severity,
    build_detection_summary_and_totals,
    detect_possible_cross_image_duplicates,
    resolve_vehicle_segment,
)
from app.pricing_sync import sync_damages_with_inventory_db
from app.schemas import (
    DamageRegion,
    DetectionRequest,
    DetectionResponse,
    PerImageDetectionResult,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["damage-detection"])
settings = get_settings()

_detector: YoloOnnxDetector | None = None
MAX_INFER_DIM = 1600
MIN_IMAGE_DIM = 64
MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_BATCH_IMAGES = 6


def get_detector() -> YoloOnnxDetector:
    global _detector
    if _detector is None:
        _detector = YoloOnnxDetector()
    return _detector


def _decode_base64_bytes(raw_b64: str) -> bytes:
    clean = (raw_b64 or "").strip()
    if "," in clean and clean.startswith("data:"):
        clean = clean.split(",", 1)[1].strip()
    clean = "".join(clean.split())
    if not clean:
        raise ValueError("Dữ liệu ảnh base64 trống.")
    pad = len(clean) % 4
    if pad:
        clean += "=" * (4 - pad)
    try:
        data = base64.b64decode(clean, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Dữ liệu ảnh base64 không hợp lệ.") from exc
    if len(data) > MAX_IMAGE_BYTES:
        raise ValueError("Kích thước ảnh vượt quá giới hạn 10MB.")
    return data


def _decode_image(data: bytes) -> np.ndarray:
    if not data:
        raise ValueError("File ảnh trống, không có dữ liệu.")
    if len(data) > MAX_IMAGE_BYTES:
        raise ValueError("Kích thước ảnh vượt quá giới hạn 10MB.")
    arr = np.frombuffer(data, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("File không phải định dạng ảnh hợp lệ (hỗ trợ JPG, PNG, WEBP) hoặc file đã bị hỏng.")
    h, w = img.shape[:2]
    if min(h, w) < MIN_IMAGE_DIM:
        raise ValueError(
            f"Độ phân giải ảnh quá nhỏ ({w}×{h} px). Vui lòng dùng ảnh có kích thước tối thiểu {MIN_IMAGE_DIM}×{MIN_IMAGE_DIM} px."
        )
    # Reject completely blank, solid-color, or pitch-black frames
    if float(np.std(img)) < 3.0:
        raise ValueError("Ảnh bị trống, tối đen hoặc đồng màu, không có chi tiết để phân tích.")
    if max(h, w) > MAX_INFER_DIM:
        scale = MAX_INFER_DIM / float(max(h, w))
        new_w = max(1, int(round(w * scale)))
        new_h = max(1, int(round(h * scale)))
        img = cv2.resize(img, (new_w, new_h), interpolation=cv2.INTER_AREA)
    return img


async def _fetch_image_url(url: str) -> bytes:
    clean_url = (url or "").strip()
    if not clean_url.startswith(("http://", "https://")):
        raise ValueError("URL ảnh không hợp lệ (phải bắt đầu bằng http:// hoặc https://).")
    try:
        async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:
            resp = await client.get(clean_url)
            resp.raise_for_status()
            ctype = (resp.headers.get("content-type") or "").lower()
            if ctype and not ctype.startswith("image/") and "octet-stream" not in ctype:
                raise ValueError(f"URL không trả về file ảnh hợp lệ (Content-Type: {ctype}).")
            if len(resp.content) > MAX_IMAGE_BYTES:
                raise ValueError("Ảnh từ URL vượt quá giới hạn 10MB.")
            return resp.content
    except ValueError:
        raise
    except httpx.HTTPError as exc:
        raise ValueError(f"Không thể tải ảnh từ URL: {exc}") from exc


async def _assemble_detection_response(
    *,
    damages: list[DamageRegion],
    vehicle_brand: str | None,
    vehicle_segment: str | None,
    image_width: int,
    image_height: int,
    elapsed_ms: float,
    annotated_b64: str | None,
    image_count: int = 1,
    image_results: list[PerImageDetectionResult] | None = None,
    possible_duplicates: list[str] | None = None,
) -> DetectionResponse:
    """Tổng hợp severity, đồng bộ giá DB `inventory-service`, tính combo discount & trả về `DetectionResponse`."""
    veh_display, seg_key, _, _ = resolve_vehicle_segment(vehicle_brand, vehicle_segment)
    synced_damages, db_recommended, db_ref_total, db_applied = (
        await sync_damages_with_inventory_db(
            damages,
            vehicle_brand,
            seg_key=seg_key,
            vehicle_display=veh_display,
        )
    )

    overall = _compute_overall_severity(synced_damages)
    totals = build_detection_summary_and_totals(
        synced_damages,
        overall,
        vehicle_brand=vehicle_brand,
        vehicle_segment=vehicle_segment,
    )

    cal_sources = {d.calibration_source for d in synced_damages if d.calibration_source}
    if "wheel" in cal_sources:
        cal_source = "wheel"
    elif "license_plate" in cal_sources:
        cal_source = "license_plate"
    else:
        cal_source = "heuristic"

    v_status = "OK" if synced_damages else "NO_DAMAGE"
    v_msg = (
        ""
        if synced_damages
        else "Không phát hiện vùng hư hỏng ngoại thất rõ ràng trên ảnh. Nếu xe có vết xước nhỏ, hãy chụp cận hơn ở nơi đủ sáng hoặc đặt lịch kiểm tra trực tiếp."
    )

    per_img = image_results or [
        PerImageDetectionResult(
            image_index=1,
            num_detections=len(synced_damages),
            overall_severity=overall,
            annotated_image_base64=annotated_b64,
            image_width=image_width,
            image_height=image_height,
            summary=totals["summary"],
            validation_message=v_msg,
            calibration_source=cal_source,
        )
    ]

    return DetectionResponse(
        success=True,
        validation_status=v_status,
        validation_message=v_msg,
        num_detections=len(synced_damages),
        damages=synced_damages,
        overall_severity=overall,
        vehicle_info=totals["vehicle_info"],
        vehicle_segment=totals["vehicle_segment"],
        segment_label_vi=totals["segment_label_vi"],
        price_multiplier=totals["price_multiplier"],
        total_area_ratio=totals["total_area_ratio"],
        total_mask_area_px=totals["total_mask_area_px"],
        total_estimated_area_cm2=totals["total_estimated_area_cm2"],
        subtotal_cost_vnd=totals["subtotal_cost_vnd"],
        combo_discount_vnd=totals["combo_discount_vnd"],
        combo_discount_note=totals["combo_discount_note"],
        total_estimated_cost_vnd=totals["total_estimated_cost_vnd"],
        total_min_cost_vnd=totals["total_min_cost_vnd"],
        total_max_cost_vnd=totals["total_max_cost_vnd"],
        recommended_items=db_recommended if db_recommended else totals["recommended_items"],
        overall_assessment=totals["overall_assessment"],
        summary=totals["summary"],
        image_width=image_width,
        image_height=image_height,
        processing_time_ms=round(elapsed_ms, 2),
        annotated_image_base64=annotated_b64,
        image_count=image_count,
        image_results=per_img,
        calibration_source=cal_source,
        db_pricing_applied=db_applied,
        db_reference_total_vnd=db_ref_total,
        possible_duplicate_groups=possible_duplicates or [],
    )


@router.post("/detect", response_model=DetectionResponse)
async def detect_damage(
    req: DetectionRequest,
    detector: YoloOnnxDetector = Depends(get_detector),
):
    """Detect vehicle damage (with pixel/cm2 segmentation mask area & vehicle-aware cost) from URL or base64."""
    if not req.image_url and not req.image_base64:
        raise HTTPException(status_code=422, detail="Provide image_url or image_base64")

    try:
        if req.image_base64:
            img_bytes = _decode_base64_bytes(req.image_base64)
        else:
            img_bytes = await _fetch_image_url(req.image_url or "")

        bgr = _decode_image(img_bytes)
        h, w = bgr.shape[:2]

        t0 = time.perf_counter()
        damages, _, annotated_b64 = await run_in_threadpool(
            detector.detect_and_annotate,
            bgr,
            req.conf_threshold,
            req.vehicle_brand,
            req.vehicle_segment,
        )
        elapsed_ms = (time.perf_counter() - t0) * 1000

        return await _assemble_detection_response(
            damages=damages,
            vehicle_brand=req.vehicle_brand,
            vehicle_segment=req.vehicle_segment,
            image_width=w,
            image_height=h,
            elapsed_ms=elapsed_ms,
            annotated_b64=annotated_b64,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Detection failed")
        raise HTTPException(status_code=500, detail=f"Detection error: {exc}") from exc


@router.post("/detect/upload", response_model=DetectionResponse)
async def detect_damage_upload(
    file: UploadFile = File(...),
    conf_threshold: float | None = Form(None),
    vehicle_brand: str | None = Form(None),
    vehicle_segment: str | None = Form(None),
    detector: YoloOnnxDetector = Depends(get_detector),
):
    """Detect vehicle damage from an uploaded image file with optional vehicle brand/segment."""
    ctype = (file.content_type or "").lower()
    if ctype and not ctype.startswith("image/") and ctype != "application/octet-stream":
        raise HTTPException(
            status_code=422,
            detail=f"File tải lên không phải hình ảnh hợp lệ (nhận được: {ctype}). Vui lòng chọn JPG, PNG hoặc WEBP.",
        )
    img_bytes = await file.read()
    try:
        bgr = _decode_image(img_bytes)
        h, w = bgr.shape[:2]
        t0 = time.perf_counter()
        damages, _, annotated_b64 = await run_in_threadpool(
            detector.detect_and_annotate,
            bgr,
            conf_threshold or settings.conf_threshold,
            vehicle_brand,
            vehicle_segment,
        )
        elapsed_ms = (time.perf_counter() - t0) * 1000
        return await _assemble_detection_response(
            damages=damages,
            vehicle_brand=vehicle_brand,
            vehicle_segment=vehicle_segment,
            image_width=w,
            image_height=h,
            elapsed_ms=elapsed_ms,
            annotated_b64=annotated_b64,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Upload detection failed")
        raise HTTPException(status_code=500, detail=f"Detection error: {exc}") from exc


@router.post("/detect/upload-batch", response_model=DetectionResponse)
async def detect_damage_upload_batch(
    files: list[UploadFile] = File(...),
    conf_threshold: float | None = Form(None),
    vehicle_brand: str | None = Form(None),
    vehicle_segment: str | None = Form(None),
    detector: YoloOnnxDetector = Depends(get_detector),
):
    """Phân tích gộp nhiều ảnh hư hỏng trong 1 lượt ở backend:
    - Chống trùng ảnh giống hệt nhau (SHA-256).
    - Tổng hợp toàn bộ vùng hư hỏng để tính đúng chiết khấu combo (10%-15%) và đồng bộ giá DB.
    - Cảnh báo các vùng nghi ngờ chụp trùng cùng 1 vết từ 2 góc khác nhau.
    """
    if not files:
        raise HTTPException(status_code=422, detail="Vui lòng gửi ít nhất 1 ảnh để phân tích.")
    if len(files) > MAX_BATCH_IMAGES:
        raise HTTPException(
            status_code=422,
            detail=f"Chỉ hỗ trợ tối đa {MAX_BATCH_IMAGES} ảnh trong một lần phân tích.",
        )

    decoded_entries: list[tuple[np.ndarray, int, int]] = []
    seen_hashes: set[str] = set()
    for upload in files:
        ctype = (upload.content_type or "").lower()
        if ctype and not ctype.startswith("image/") and ctype != "application/octet-stream":
            raise HTTPException(
                status_code=422,
                detail=f"File '{upload.filename}' không phải hình ảnh hợp lệ (nhận được: {ctype}).",
            )
        img_bytes = await upload.read()
        digest = hashlib.sha256(img_bytes).hexdigest()
        if digest in seen_hashes:
            continue
        seen_hashes.add(digest)
        try:
            bgr = _decode_image(img_bytes)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        h, w = bgr.shape[:2]
        decoded_entries.append((bgr, h, w))

    if not decoded_entries:
        raise HTTPException(status_code=422, detail="Không có ảnh hợp lệ để phân tích.")

    try:
        t0 = time.perf_counter()
        all_damages: list[DamageRegion] = []
        image_results: list[PerImageDetectionResult] = []
        primary_annotated: str | None = None
        primary_w = decoded_entries[0][2]
        primary_h = decoded_entries[0][1]

        for pos, (bgr, h, w) in enumerate(decoded_entries, start=1):
            damages, _, annotated_b64 = await run_in_threadpool(
                detector.detect_and_annotate,
                bgr,
                conf_threshold or settings.conf_threshold,
                vehicle_brand,
                vehicle_segment,
            )
            tagged = [d.model_copy(update={"image_index": pos}) for d in damages]
            all_damages.extend(tagged)

            per_overall = _compute_overall_severity(tagged)
            per_totals = build_detection_summary_and_totals(
                tagged,
                per_overall,
                vehicle_brand=vehicle_brand,
                vehicle_segment=vehicle_segment,
            )
            cal_src = (
                "wheel"
                if any(d.calibration_source == "wheel" for d in tagged)
                else "license_plate"
                if any(d.calibration_source == "license_plate" for d in tagged)
                else "heuristic"
            )
            image_results.append(
                PerImageDetectionResult(
                    image_index=pos,
                    num_detections=len(tagged),
                    overall_severity=per_overall,
                    annotated_image_base64=annotated_b64,
                    image_width=w,
                    image_height=h,
                    summary=per_totals["summary"],
                    validation_message=(
                        ""
                        if tagged
                        else "Không phát hiện vùng hư hỏng ngoại thất rõ ràng trên ảnh này."
                    ),
                    calibration_source=cal_src,
                )
            )
            if primary_annotated is None and annotated_b64 and tagged:
                primary_annotated = annotated_b64
                primary_w = w
                primary_h = h

        if primary_annotated is None and image_results:
            primary_annotated = image_results[0].annotated_image_base64

        elapsed_ms = (time.perf_counter() - t0) * 1000
        dup_warnings = detect_possible_cross_image_duplicates(all_damages)

        return await _assemble_detection_response(
            damages=all_damages,
            vehicle_brand=vehicle_brand,
            vehicle_segment=vehicle_segment,
            image_width=primary_w,
            image_height=primary_h,
            elapsed_ms=elapsed_ms,
            annotated_b64=primary_annotated,
            image_count=len(decoded_entries),
            image_results=image_results,
            possible_duplicates=dup_warnings,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Batch upload detection failed")
        raise HTTPException(status_code=500, detail=f"Batch detection error: {exc}") from exc


@router.post("/detect/visualize", response_class=Response)
async def detect_damage_visualize(
    file: UploadFile = File(...),
    conf_threshold: float | None = None,
    detector: YoloOnnxDetector = Depends(get_detector),
):
    """Upload an image and receive the annotated JPEG image directly."""
    img_bytes = await file.read()
    try:
        bgr = _decode_image(img_bytes)
        _, annotated_bgr, _ = await run_in_threadpool(
            detector.detect_and_annotate, bgr, conf_threshold or settings.conf_threshold
        )
        ok, buf = cv2.imencode(".jpg", annotated_bgr, [int(cv2.IMWRITE_JPEG_QUALITY), 95])
        if not ok:
            raise RuntimeError("Failed to encode annotated image")
        return Response(content=buf.tobytes(), media_type="image/jpeg")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Visualize detection failed")
        raise HTTPException(status_code=500, detail=f"Detection error: {exc}") from exc


@router.get("/health")
async def health():
    return {"status": "ok", "service": "damage-detection-service"}
