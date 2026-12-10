"""Cryptographic HS256 JWT verification and RBAC guard for Admin/Manager AI endpoints."""
from __future__ import annotations

import base64
from dataclasses import dataclass
import hashlib
import hmac
import json
import time
from typing import Optional

from fastapi import HTTPException, status

from app.config import get_settings

ALLOWED_ADMIN_AI_ROLES: frozenset[str] = frozenset({"ROLE_ADMIN", "ROLE_MANAGER"})


@dataclass(frozen=True)
class AdminPrincipal:
    """Verified identity extracted from a signed Spring Boot HS256 JWT."""

    raw_token: str
    username: str
    user_id: str
    full_name: str
    authorities: frozenset[str]

    @property
    def is_admin(self) -> bool:
        return "ROLE_ADMIN" in self.authorities

    @property
    def is_manager(self) -> bool:
        return "ROLE_MANAGER" in self.authorities

    def has_authority(self, authority: str) -> bool:
        return authority in self.authorities

    def has_any_authority(self, *authorities: str) -> bool:
        return any(a in self.authorities for a in authorities)

    def has_all_authorities(self, *authorities: str) -> bool:
        return all(a in self.authorities for a in authorities)

    @property
    def auth_headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.raw_token}"}


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * ((4 - len(segment) % 4) % 4)
    return base64.urlsafe_b64decode(segment + padding)


def _decode_signing_key(secret_b64: str) -> bytes:
    try:
        key_bytes = base64.b64decode(secret_b64.strip(), validate=True)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Cấu hình JWT_SECRET trên agent-service không hợp lệ (phải là chuỗi Base64).",
        ) from exc
    if len(key_bytes) < 32:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Cấu hình JWT_SECRET trên agent-service phải giải mã đủ tối thiểu 32 bytes.",
        )
    return key_bytes


def verify_admin_jwt(
    authorization: Optional[str],
    jwt_secret_override: Optional[str] = None,
) -> AdminPrincipal:
    """Verify HS256 JWT signature, expiration, and enforce ROLE_ADMIN or ROLE_MANAGER."""
    if not authorization or not authorization.strip():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Vui lòng đăng nhập tài khoản Quản trị hoặc Quản lý để sử dụng Trợ lý Điều hành AI.",
        )

    raw = authorization.strip()
    if raw.lower().startswith("bearer "):
        raw = raw[7:].strip()
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Thiếu Bearer JWT token trong header Authorization.",
        )

    settings = get_settings()
    secret_b64 = jwt_secret_override or (
        settings.jwt_secret.get_secret_value().strip() if settings.jwt_secret else ""
    )
    if not secret_b64:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Máy chủ AI chưa được cấu hình JWT_SECRET để xác thực quyền quản trị.",
        )

    signing_key = _decode_signing_key(secret_b64)

    parts = raw.split(".")
    if len(parts) != 3:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Định dạng JWT token không hợp lệ.",
        )

    header_b64, payload_b64, sig_b64 = parts
    try:
        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        provided_sig = _b64url_decode(sig_b64)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Không thể giải mã JWT token.",
        ) from exc

    if not isinstance(header, dict) or header.get("alg") != "HS256":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Thuật toán ký JWT không được hỗ trợ (chỉ chấp nhận HS256).",
        )

    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = hmac.new(signing_key, signing_input, hashlib.sha256).digest()
    if not hmac.compare_digest(provided_sig, expected_sig):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Chữ ký JWT không hợp lệ hoặc đã bị thay đổi.",
        )

    if not isinstance(payload, dict):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Nội dung JWT payload không hợp lệ.",
        )

    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or exp <= time.time():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phiên đăng nhập đã hết hạn. Vui lòng tải lại trang hoặc đăng nhập lại.",
        )

    raw_authorities = payload.get("authorities")
    if isinstance(raw_authorities, list):
        authorities = frozenset(str(a) for a in raw_authorities if isinstance(a, str))
    else:
        authorities = frozenset()

    if not (authorities & ALLOWED_ADMIN_AI_ROLES):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Truy cập bị từ chối: Chỉ tài khoản ADMIN hoặc MANAGER mới được phép sử dụng Trợ lý Điều hành AI.",
        )

    username = str(payload.get("sub") or "").strip()
    user_id = str(payload.get("userId") or username).strip()
    full_name = str(payload.get("fullName") or username or "Quản lý").strip()
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="JWT token thiếu định danh người dùng (sub/userId).",
        )

    return AdminPrincipal(
        raw_token=raw,
        username=username or user_id,
        user_id=user_id,
        full_name=full_name,
        authorities=authorities,
    )
