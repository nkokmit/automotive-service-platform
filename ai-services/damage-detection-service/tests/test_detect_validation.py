"""Unit tests for image validation in damage-detection-service."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

DAMAGE_SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(DAMAGE_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(DAMAGE_SERVICE_DIR))

cv2 = pytest.importorskip("cv2")
np = pytest.importorskip("numpy")

from app.routers.detect import _decode_base64_bytes, _decode_image  # noqa: E402


def test_decode_image_rejects_corrupt_tiny_and_blank_images():
    with pytest.raises(ValueError, match="hỏng|hợp lệ"):
        _decode_image(b"this is plain text not an image")

    with pytest.raises(ValueError, match="trống"):
        _decode_image(b"")

    tiny = np.zeros((32, 32, 3), dtype=np.uint8)
    ok, buf = cv2.imencode(".png", tiny)
    assert ok
    with pytest.raises(ValueError, match="quá nhỏ"):
        _decode_image(buf.tobytes())

    blank = np.full((128, 128, 3), 255, dtype=np.uint8)
    ok2, buf2 = cv2.imencode(".png", blank)
    assert ok2
    with pytest.raises(ValueError, match="trống|đồng màu"):
        _decode_image(buf2.tobytes())


def test_decode_base64_bytes_rejects_invalid_data():
    with pytest.raises(ValueError, match="trống"):
        _decode_base64_bytes("")

    with pytest.raises(ValueError, match="không hợp lệ"):
        _decode_base64_bytes("not@valid#base64!")
