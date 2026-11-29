"""Tools: search_car_news & read_news_article – live news-service integration with Qdrant fallback."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import html
import logging
import re
import unicodedata
from typing import Any, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import httpx
from langchain_core.tools import tool
from qdrant_client import AsyncQdrantClient
from qdrant_client.models import (
    SparseVector,
    Prefetch,
    FusionQuery,
    Fusion,
)

from app.config import get_settings
from app.tools.schemas import ReadNewsArticleInput, SearchCarNewsInput

logger = logging.getLogger(__name__)
settings = get_settings()

_dense_model = None
_sparse_model = None
_HTML_TAG_RE = re.compile(r"<[^>]+>")
_MULTI_SPACE_RE = re.compile(r"[ \t]+")
_MULTI_NEWLINE_RE = re.compile(r"\n{3,}")


def _strip_html(raw: Optional[str]) -> str:
    """Convert HTML article content to clean plain text for the LLM."""
    if not raw:
        return ""
    text = re.sub(r"</?(p|div|br|li|h[1-6]|tr)[^>]*>", "\n", raw, flags=re.IGNORECASE)
    text = _HTML_TAG_RE.sub("", text)
    text = html.unescape(text)
    text = _MULTI_SPACE_RE.sub(" ", text)
    text = re.sub(r" *\n *", "\n", text)
    text = _MULTI_NEWLINE_RE.sub("\n\n", text)
    return text.strip()


def _normalize_text(value: str) -> str:
    """Lowercase and strip Vietnamese diacritics for fuzzy category matching."""
    nfkd = unicodedata.normalize("NFKD", value.strip().lower())
    stripped = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    return stripped.replace("đ", "d")


def _format_published_date(iso_str: Optional[str]) -> str:
    if not iso_str:
        return ""
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        try:
            tz = ZoneInfo(settings.schedule_zone_id)
        except ZoneInfoNotFoundError:
            tz = timezone(timedelta(hours=7))
        return dt.astimezone(tz).strftime("%d/%m/%Y")
    except Exception:
        return str(iso_str)[:10]


def _unwrap_envelope(resp: httpx.Response) -> tuple[bool, Any]:
    """Unwrap Spring Boot ApiResponse<T> envelope."""
    try:
        payload = resp.json()
    except Exception:
        payload = None
    if resp.is_error:
        msg = payload.get("message") if isinstance(payload, dict) else None
        return False, msg or f"HTTP {resp.status_code}"
    if isinstance(payload, dict) and "code" in payload:
        if payload.get("code", 0) != 0:
            return False, payload.get("message") or "Yêu cầu không thành công"
        return True, payload.get("result")
    return True, payload


def _encode_dense(query: str) -> list[float]:
    global _dense_model
    if _dense_model is None:
        try:
            from fastembed import TextEmbedding
            _dense_model = ("fastembed", TextEmbedding(model_name=settings.qdrant_dense_model))
        except Exception:
            from sentence_transformers import SentenceTransformer
            _dense_model = ("st", SentenceTransformer(settings.qdrant_dense_model))
    kind, model = _dense_model
    if kind == "fastembed":
        return list(model.embed([query]))[0].tolist()
    return model.encode(query).tolist()


def _encode_sparse(text: str) -> SparseVector:
    """Encode text into a Qdrant SparseVector using cached FastEmbed BM25 or deterministic lexical TF fallback."""
    global _sparse_model
    if _sparse_model is None:
        try:
            from fastembed import SparseTextEmbedding
            _sparse_model = ("bm25", SparseTextEmbedding(model_name="Qdrant/bm25"))
        except Exception:
            _sparse_model = ("crc32", None)

    kind, model = _sparse_model
    if kind == "bm25" and model is not None:
        try:
            sparse_embedding = list(model.embed([text]))[0]
            return SparseVector(
                indices=sparse_embedding.indices.tolist(),
                values=sparse_embedding.values.tolist(),
            )
        except Exception:
            pass

    import math
    import re
    import zlib
    from collections import Counter

    tokens = re.findall(r"\w+", text.lower())
    counts = Counter(
        zlib.crc32(t.encode("utf-8")) % 1_000_000
        for t in tokens
        if len(t) > 1
    )
    indices = sorted(counts.keys())
    values = [round(1.0 + math.log(counts[i]), 4) for i in indices]
    return SparseVector(indices=indices, values=values)


async def _hybrid_search(
    client: AsyncQdrantClient,
    collection: str,
    query: str,
    limit: int,
) -> list[dict[str, Any]]:
    """Run Qdrant hybrid search combining dense and BM25/lexical sparse vectors."""
    collections_resp = await client.get_collections()
    existing = [c.name for c in collections_resp.collections]
    if collection not in existing:
        from app.seed import ensure_qdrant_seeded
        await ensure_qdrant_seeded(client, collection)

    dense_vector = _encode_dense(query)
    sparse_vec = _encode_sparse(query)

    if sparse_vec:
        results = await client.query_points(
            collection_name=collection,
            prefetch=[
                Prefetch(
                    query=dense_vector,
                    using="dense",
                    limit=limit * 2,
                ),
                Prefetch(
                    query=sparse_vec,
                    using="sparse",
                    limit=limit * 2,
                ),
            ],
            query=FusionQuery(fusion=Fusion.RRF),
            limit=limit,
            with_payload=True,
        )
    else:
        results = await client.query_points(
            collection_name=collection,
            query=dense_vector,
            using="dense",
            limit=limit,
            with_payload=True,
        )

    return [
        {
            "id": str(pt.id),
            "score": round(pt.score, 4) if hasattr(pt, "score") else None,
            **pt.payload,
        }
        for pt in results.points
    ]


async def _resolve_category_id(
    http_client: httpx.AsyncClient,
    base_url: str,
    category_query: str,
) -> Optional[str]:
    """Resolve a category name or code to its UUID via GET /api/news-categories/all."""
    resp = await http_client.get(f"{base_url}/api/news-categories/all")
    ok, categories = _unwrap_envelope(resp)
    if not ok or not isinstance(categories, list):
        return None
    target = _normalize_text(category_query)
    for cat in categories:
        if not isinstance(cat, dict):
            continue
        code = _normalize_text(str(cat.get("code") or ""))
        name = _normalize_text(str(cat.get("name") or ""))
        if target == code or target == name or target in name or target in code:
            return str(cat.get("id"))
    return None


async def _fetch_news_service_articles(
    http_client: httpx.AsyncClient,
    query: Optional[str],
    featured: Optional[bool],
    category: Optional[str],
    limit: int,
) -> tuple[bool, list[dict[str, Any]] | str]:
    """Query live published articles from news-service through API Gateway."""
    base = settings.effective_gateway_url
    clean_query = (query or "").strip() or None
    clean_category = (category or "").strip() or None

    if featured is True and not clean_query and not clean_category:
        resp = await http_client.get(
            f"{base}/api/news-articles/featured",
            params={"page": 0, "size": limit},
        )
        ok, result = _unwrap_envelope(resp)
        if not ok:
            return False, str(result)
        items = result.get("items", []) if isinstance(result, dict) else (result or [])
        return True, items

    params: dict[str, Any] = {
        "page": 0,
        "size": limit,
        "sortBy": "publishedAt",
        "sortDirection": "DESC",
    }
    if clean_query:
        params["keyword"] = clean_query
    if featured is not None:
        params["featured"] = str(featured).lower()
    if clean_category:
        cat_id = await _resolve_category_id(http_client, base, clean_category)
        if cat_id:
            params["categoryId"] = cat_id

    resp = await http_client.get(f"{base}/api/news-articles", params=params)
    ok, result = _unwrap_envelope(resp)
    if not ok:
        return False, str(result)
    items = result.get("items", []) if isinstance(result, dict) else (result or [])
    return True, items


def _format_live_articles(articles: list[dict[str, Any]]) -> str:
    lines: list[str] = []
    for i, art in enumerate(articles, 1):
        title = art.get("title") or "Không có tiêu đề"
        slug = art.get("slug") or ""
        category_name = art.get("categoryName") or ""
        summary = _strip_html(art.get("summary") or art.get("content") or "")[:320]
        pub_date = _format_published_date(art.get("publishedAt"))
        views = art.get("viewCount")
        meta_parts = [p for p in (category_name, f"Ngày đăng: {pub_date}" if pub_date else "", f"{views} lượt xem" if views is not None else "") if p]
        meta_str = f" ({' | '.join(meta_parts)})" if meta_parts else ""
        slug_str = f"\n   Slug: `{slug}` | Link: `/news/{slug}`" if slug else ""
        lines.append(
            f"{i}. **{title}**{meta_str}\n"
            f"   {summary}{'...' if len(summary) >= 320 else ''}{slug_str}"
        )
    return "\n\n".join(lines)


def _append_unique_source(
    capture: Optional[list[dict[str, Any]]],
    *,
    title: str,
    url: str,
    slug: Optional[str] = None,
    category: Optional[str] = None,
    source: Optional[str] = None,
) -> None:
    """Record a deduplicated news/article source for the ChatResponse."""
    if capture is None or not title or not url:
        return
    if any(item.get("url") == url or item.get("title") == title for item in capture):
        return
    entry: dict[str, Any] = {"title": title, "url": url}
    if slug:
        entry["slug"] = slug
    if category:
        entry["category"] = category
    if source:
        entry["source"] = source
    capture.append(entry)


def make_news_tools(
    qdrant_client: AsyncQdrantClient,
    http_client: Optional[httpx.AsyncClient] = None,
    sources_capture: Optional[list[dict[str, Any]]] = None,
):
    """Factory returning (search_car_news, read_news_article) backed by news-service + Qdrant fallback."""

    @tool(args_schema=SearchCarNewsInput)
    async def search_car_news(
        query: Optional[str] = None,
        featured: Optional[bool] = None,
        category: Optional[str] = None,
        limit: int = 5,
        collection: str = "car_news",
    ) -> str:
        """Tìm kiếm và liệt kê bài viết tin tức, cẩm nang bảo dưỡng mới nhất từ `news-service` (có fallback sang Qdrant).

        Dùng công cụ này khi người dùng hỏi về:
        - Tin tức ô tô mới nhất, bài viết nổi bật trên hệ thống AutoCare
        - Tìm bài viết theo từ khóa hoặc danh mục
        - Cẩm nang bảo dưỡng, kinh nghiệm chăm sóc xe, triệu hồi xe
        """
        sections: list[str] = []
        live_articles: list[dict[str, Any]] = []

        if http_client is not None:
            try:
                ok, data = await _fetch_news_service_articles(
                    http_client, query=query, featured=featured, category=category, limit=limit
                )
                if ok and isinstance(data, list) and data:
                    live_articles = data
                    for art in live_articles:
                        slug = art.get("slug") or ""
                        _append_unique_source(
                            sources_capture,
                            title=str(art.get("title") or "Bài viết AutoCare"),
                            url=f"/news/{slug}" if slug else "/news",
                            slug=slug or None,
                            category=art.get("categoryName") or None,
                            source="AutoCare News",
                        )
                    sections.append(
                        "### Tin tức từ hệ thống AutoCare (`news-service`):\n"
                        + _format_live_articles(live_articles)
                        + "\n\n*(Gợi ý: Có thể gọi `read_news_article(slug=...)` để đọc toàn bộ nội dung bài viết cụ thể.)*"
                    )
            except Exception as exc:
                logger.warning("news-service lookup failed (falling back to Qdrant): %s", exc)

        # Fallback or supplement with Qdrant semantic search when a query is given and live results are empty
        clean_query = (query or "").strip()
        if not live_articles and clean_query:
            try:
                hits = await _hybrid_search(qdrant_client, collection, clean_query, limit)
                if hits:
                    q_lines = []
                    for i, h in enumerate(hits, 1):
                        title = h.get("title", "Untitled")
                        content = h.get("content", h.get("text", ""))[:350]
                        source = h.get("source", "")
                        url = h.get("url", "")
                        if url:
                            _append_unique_source(
                                sources_capture,
                                title=str(title),
                                url=str(url),
                                source=str(source) if source else "AutoCare Knowledge",
                            )
                        q_lines.append(
                            f"{i}. **{title}**\n   {content}...\n   Nguồn: {source} ({url})"
                        )
                    sections.append(
                        "### Tài liệu tham khảo từ cơ sở tri thức Qdrant:\n"
                        + "\n\n".join(q_lines)
                    )
            except Exception as exc:
                logger.error("Qdrant hybrid search failed: %s", exc)
                if not sections:
                    return f"Hiện chưa thể kết nối tới dịch vụ tin tức hoặc Qdrant ({exc})."

        if not sections:
            return "Hiện chưa tìm thấy bài viết tin tức phù hợp trên hệ thống."

        return "\n\n".join(sections)

    @tool(args_schema=ReadNewsArticleInput)
    async def read_news_article(slug: str) -> str:
        """Đọc chi tiết toàn bộ nội dung một bài viết tin tức từ `news-service` theo `slug`."""
        if http_client is None:
            return "Chưa cấu hình kết nối tới `news-service` để đọc chi tiết bài viết."
        clean_slug = (slug or "").strip().lstrip("/")
        if clean_slug.startswith("news/"):
            clean_slug = clean_slug[len("news/"):]
        if not clean_slug:
            return "Vui lòng cung cấp `slug` của bài viết cần đọc."

        base = settings.effective_gateway_url
        try:
            resp = await http_client.get(f"{base}/api/news-articles/{clean_slug}")
            ok, art = _unwrap_envelope(resp)
            if not ok or not isinstance(art, dict):
                return f"Không tìm thấy bài viết với slug `{clean_slug}` ({art})."

            title = art.get("title") or clean_slug
            category_name = art.get("categoryName") or "Tin tức"
            author = art.get("authorName") or "AutoCare"
            pub_date = _format_published_date(art.get("publishedAt"))
            summary = _strip_html(art.get("summary"))
            body = _strip_html(art.get("content"))
            if len(body) > 3500:
                body = body[:3500].rstrip() + "\n...(nội dung đã được rút gọn)..."

            resolved_slug = art.get("slug") or clean_slug
            _append_unique_source(
                sources_capture,
                title=str(title),
                url=f"/news/{resolved_slug}",
                slug=str(resolved_slug),
                category=str(category_name),
                source="AutoCare News",
            )

            header = (
                f"**{title}**\n"
                f"- Danh mục: {category_name} | Tác giả: {author}"
                + (f" | Ngày đăng: {pub_date}" if pub_date else "")
                + f"\n- Link bài viết: `/news/{resolved_slug}`"
            )
            parts = [header]
            if summary:
                parts.append(f"**Tóm tắt:** {summary}")
            if body:
                parts.append(f"**Nội dung chi tiết:**\n{body}")
            return "\n\n".join(parts)
        except Exception as exc:
            logger.error("read_news_article failed: %s", exc)
            return f"Không thể đọc chi tiết bài viết `{clean_slug}` lúc này ({exc})."

    return search_car_news, read_news_article


def make_search_car_news_tool(
    qdrant_client: AsyncQdrantClient,
    http_client: Optional[httpx.AsyncClient] = None,
):
    """Backwards-compatible factory returning only the search_car_news tool."""
    search_tool, _ = make_news_tools(qdrant_client, http_client=http_client)
    return search_tool
