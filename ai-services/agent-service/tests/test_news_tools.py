"""Unit tests for live news-service tools (search_car_news & read_news_article)."""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path
from unittest.mock import MagicMock

import httpx

AGENT_SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(AGENT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AGENT_SERVICE_DIR))

from app.tools.search_car_news import make_news_tools  # noqa: E402

CAT_UUID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
ARTICLE_SLUG = "huong-dan-bao-duong-dinh-ky-5000km"


def _make_news_mock_client(calls: list[tuple[str, str, dict]]):
    def handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.method, request.url.path, dict(request.url.params.multi_items())))
        if request.url.path == "/api/news-categories/all":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "message": "OK",
                    "result": [
                        {"id": CAT_UUID, "code": "MAINTENANCE", "name": "Bảo dưỡng xe"},
                    ],
                },
            )
        if request.url.path == "/api/news-articles/featured":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "message": "OK",
                    "result": {
                        "items": [
                            {
                                "id": "art-1",
                                "slug": ARTICLE_SLUG,
                                "title": "Hướng dẫn bảo dưỡng định kỳ 5.000 km",
                                "categoryName": "Bảo dưỡng xe",
                                "summary": "Các hạng mục quan trọng cần kiểm tra ở mốc 5.000 km.",
                                "publishedAt": "2026-11-20T03:00:00Z",
                                "viewCount": 128,
                            }
                        ]
                    },
                },
            )
        if request.url.path == "/api/news-articles":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "message": "OK",
                    "result": {
                        "items": [
                            {
                                "id": "art-1",
                                "slug": ARTICLE_SLUG,
                                "title": "Hướng dẫn bảo dưỡng định kỳ 5.000 km",
                                "categoryName": "Bảo dưỡng xe",
                                "summary": "<p>Thay dầu nhớt &amp; kiểm tra phanh định kỳ.</p>",
                                "publishedAt": "2026-11-20T03:00:00Z",
                                "viewCount": 128,
                            }
                        ]
                    },
                },
            )
        if request.url.path == f"/api/news-articles/{ARTICLE_SLUG}":
            return httpx.Response(
                200,
                json={
                    "code": 0,
                    "message": "OK",
                    "result": {
                        "id": "art-1",
                        "slug": ARTICLE_SLUG,
                        "title": "Hướng dẫn bảo dưỡng định kỳ 5.000 km",
                        "categoryName": "Bảo dưỡng xe",
                        "authorName": "Kỹ sư AutoCare",
                        "summary": "Tóm tắt mốc bảo dưỡng 5.000 km.",
                        "content": "<h2>1. Thay dầu máy</h2><p>Nên thay mỗi 5.000 km hoặc 6 tháng.</p>",
                        "publishedAt": "2026-11-20T03:00:00Z",
                    },
                },
            )
        return httpx.Response(404, json={"code": 4004, "message": "Không tìm thấy bài viết"})

    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_search_and_read_news_from_news_service():
    async def _run():
        calls: list[tuple[str, str, dict]] = []
        sources_capture: list[dict] = []
        qdrant = MagicMock()
        async with _make_news_mock_client(calls) as client:
            search_news, read_article = make_news_tools(
                qdrant, http_client=client, sources_capture=sources_capture
            )

            # 1. Featured news without keyword
            featured_out = await search_news.ainvoke({"featured": True, "limit": 3})
            assert "Hướng dẫn bảo dưỡng định kỳ 5.000 km" in featured_out
            assert f"/news/{ARTICLE_SLUG}" in featured_out

            # 2. Search with keyword + category resolution
            search_out = await search_news.ainvoke(
                {"query": "bảo dưỡng", "category": "Bảo dưỡng", "limit": 5}
            )
            assert "Thay dầu nhớt & kiểm tra phanh định kỳ." in search_out
            assert "<p>" not in search_out
            assert any(
                path == "/api/news-articles" and params.get("categoryId") == CAT_UUID
                for _, path, params in calls
            )

            # 3. Read full article by slug (HTML stripped cleanly)
            detail_out = await read_article.ainvoke({"slug": ARTICLE_SLUG})
            assert "1. Thay dầu máy" in detail_out
            assert "Nên thay mỗi 5.000 km hoặc 6 tháng." in detail_out
            assert "<h2>" not in detail_out
            assert "Kỹ sư AutoCare" in detail_out

        # Deduplicated structured source captured for ChatResponse
        assert len(sources_capture) == 1
        assert sources_capture[0]["title"] == "Hướng dẫn bảo dưỡng định kỳ 5.000 km"
        assert sources_capture[0]["url"] == f"/news/{ARTICLE_SLUG}"
        assert sources_capture[0]["category"] == "Bảo dưỡng xe"

    asyncio.run(_run())
