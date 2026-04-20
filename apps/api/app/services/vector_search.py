# Bu servis, pgvector üzerinde semantic ve hybrid arama yapan retrieval katmanını sağlar.
# Pivot v3: Embedding + pgvector tabanlı evidence retrieval.

from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session, sessionmaker

from app.core.settings import settings
from app.services.embedding_client import EmbeddingClient, get_embedding_client

logger = logging.getLogger(__name__)


@dataclass
class SearchResult:
    """Tek bir arama sonucunu temsil eder."""

    chunk_id: str
    source_document_id: str
    text: str
    score: float
    page: int | None = None
    section_label: str | None = None
    metadata: dict[str, Any] | None = None


@dataclass
class SearchResponse:
    """Arama sonuçlarının tamamını taşır."""

    results: list[SearchResult]
    query: str
    mode: str
    latency_ms: int
    total_results: int


@dataclass
class VectorSearchService:
    """
    pgvector üzerinde semantic ve hybrid arama yapar.

    Kullanım:
        service = get_vector_search_service()
        results = await service.semantic_search(
            query="Scope 2 emisyonları",
            tenant_id="ten_001",
            project_id="prj_100",
            top_k=10,
        )
    """

    connection_string: str = field(
        default_factory=lambda: settings.pgvector_connection_string,
    )
    embedding_client: EmbeddingClient = field(
        default_factory=get_embedding_client,
    )

    _engine: Any = field(default=None, init=False, repr=False)
    _session_factory: Any = field(default=None, init=False, repr=False)

    def _get_session(self) -> Session:
        if self._engine is None:
            self._engine = create_engine(
                self.connection_string,
                pool_pre_ping=True,
                pool_size=5,
                max_overflow=10,
            )
            self._session_factory = sessionmaker(bind=self._engine)
        return self._session_factory()

    async def semantic_search(
        self,
        query: str,
        *,
        tenant_id: str | None = None,
        project_id: str | None = None,
        top_k: int = 10,
        score_threshold: float = 0.0,
    ) -> SearchResponse:
        """
        Semantic arama yapar: query'yi embed edip pgvector cosine similarity ile arar.

        Args:
            query: Arama metni
            tenant_id: Tenant izolasyonu için (opsiyonel)
            project_id: Proje izolasyonu için (opsiyonel)
            top_k: Döndürülecek maksimum sonuç sayısı
            score_threshold: Minimum benzerlik skoru
        """
        start_time = time.monotonic()

        # Query'yi embed et
        embed_result = await self.embedding_client.embed_text_single(query)
        query_vector = embed_result.vectors[0]

        # pgvector cosine similarity sorgusu
        session = self._get_session()
        try:
            # Temel SQL — pgvector <=> operatörü cosine distance döndürür
            # Similarity = 1 - distance
            filters = []
            params: dict[str, Any] = {
                "query_vector": str(query_vector),
                "top_k": top_k,
                "threshold": score_threshold,
            }

            if tenant_id:
                filters.append("sd.tenant_id = :tenant_id")
                params["tenant_id"] = tenant_id
            if project_id:
                filters.append("sd.project_id = :project_id")
                params["project_id"] = project_id

            where_clause = ""
            if filters:
                where_clause = "WHERE " + " AND ".join(filters)

            sql = text(f"""
                SELECT
                    c.id AS chunk_id,
                    c.source_document_id,
                    c.text,
                    c.page,
                    c.section_label,
                    1 - (e.vector_ref::vector <=> :query_vector::vector) AS score
                FROM embeddings e
                JOIN chunks c ON c.id = e.chunk_id
                JOIN source_documents sd ON sd.id = c.source_document_id
                {where_clause}
                ORDER BY e.vector_ref::vector <=> :query_vector::vector
                LIMIT :top_k
            """)

            rows = session.execute(sql, params).fetchall()

            results = [
                SearchResult(
                    chunk_id=row.chunk_id,
                    source_document_id=row.source_document_id,
                    text=row.text,
                    score=float(row.score),
                    page=row.page,
                    section_label=row.section_label,
                )
                for row in rows
                if float(row.score) >= score_threshold
            ]

        finally:
            session.close()

        latency_ms = int((time.monotonic() - start_time) * 1000)

        logger.info(
            "Semantic search tamamlandı: query='%s' results=%d latency=%dms",
            query[:50],
            len(results),
            latency_ms,
        )

        return SearchResponse(
            results=results,
            query=query,
            mode="semantic",
            latency_ms=latency_ms,
            total_results=len(results),
        )

    async def keyword_search(
        self,
        query: str,
        *,
        tenant_id: str | None = None,
        project_id: str | None = None,
        top_k: int = 10,
    ) -> SearchResponse:
        """
        PostgreSQL full-text search (tsvector/tsquery) ile keyword arama yapar.
        """
        start_time = time.monotonic()

        session = self._get_session()
        try:
            filters = []
            params: dict[str, Any] = {
                "query": query,
                "top_k": top_k,
            }

            if tenant_id:
                filters.append("sd.tenant_id = :tenant_id")
                params["tenant_id"] = tenant_id
            if project_id:
                filters.append("sd.project_id = :project_id")
                params["project_id"] = project_id

            where_clause = ""
            if filters:
                where_clause = "AND " + " AND ".join(filters)

            sql = text(f"""
                SELECT
                    c.id AS chunk_id,
                    c.source_document_id,
                    c.text,
                    c.page,
                    c.section_label,
                    ts_rank(to_tsvector('simple', c.text), plainto_tsquery('simple', :query)) AS score
                FROM chunks c
                JOIN source_documents sd ON sd.id = c.source_document_id
                WHERE to_tsvector('simple', c.text) @@ plainto_tsquery('simple', :query)
                {where_clause}
                ORDER BY score DESC
                LIMIT :top_k
            """)

            rows = session.execute(sql, params).fetchall()

            results = [
                SearchResult(
                    chunk_id=row.chunk_id,
                    source_document_id=row.source_document_id,
                    text=row.text,
                    score=float(row.score),
                    page=row.page,
                    section_label=row.section_label,
                )
                for row in rows
            ]

        finally:
            session.close()

        latency_ms = int((time.monotonic() - start_time) * 1000)

        logger.info(
            "Keyword search tamamlandı: query='%s' results=%d latency=%dms",
            query[:50],
            len(results),
            latency_ms,
        )

        return SearchResponse(
            results=results,
            query=query,
            mode="keyword",
            latency_ms=latency_ms,
            total_results=len(results),
        )

    async def hybrid_search(
        self,
        query: str,
        *,
        tenant_id: str | None = None,
        project_id: str | None = None,
        top_k: int = 10,
        semantic_weight: float = 0.7,
        keyword_weight: float = 0.3,
    ) -> SearchResponse:
        """
        Semantic + keyword aramayı birleştirip Reciprocal Rank Fusion (RRF) ile sıralar.

        Args:
            semantic_weight: Semantic sonuçların ağırlığı (0-1)
            keyword_weight: Keyword sonuçların ağırlığı (0-1)
        """
        start_time = time.monotonic()

        # Her iki aramayı paralel çalıştır
        semantic_resp = await self.semantic_search(
            query, tenant_id=tenant_id, project_id=project_id, top_k=top_k * 2,
        )
        keyword_resp = await self.keyword_search(
            query, tenant_id=tenant_id, project_id=project_id, top_k=top_k * 2,
        )

        # RRF ile birleştir
        rrf_k = 60  # standart RRF sabiti
        chunk_scores: dict[str, float] = {}
        chunk_map: dict[str, SearchResult] = {}

        for rank, result in enumerate(semantic_resp.results):
            rrf_score = semantic_weight / (rrf_k + rank + 1)
            chunk_scores[result.chunk_id] = chunk_scores.get(result.chunk_id, 0) + rrf_score
            chunk_map[result.chunk_id] = result

        for rank, result in enumerate(keyword_resp.results):
            rrf_score = keyword_weight / (rrf_k + rank + 1)
            chunk_scores[result.chunk_id] = chunk_scores.get(result.chunk_id, 0) + rrf_score
            if result.chunk_id not in chunk_map:
                chunk_map[result.chunk_id] = result

        # Skorlara göre sırala
        sorted_ids = sorted(chunk_scores.keys(), key=lambda cid: chunk_scores[cid], reverse=True)

        results = []
        for chunk_id in sorted_ids[:top_k]:
            r = chunk_map[chunk_id]
            results.append(
                SearchResult(
                    chunk_id=r.chunk_id,
                    source_document_id=r.source_document_id,
                    text=r.text,
                    score=chunk_scores[chunk_id],
                    page=r.page,
                    section_label=r.section_label,
                )
            )

        latency_ms = int((time.monotonic() - start_time) * 1000)

        logger.info(
            "Hybrid search tamamlandı: query='%s' results=%d latency=%dms",
            query[:50],
            len(results),
            latency_ms,
        )

        return SearchResponse(
            results=results,
            query=query,
            mode="hybrid",
            latency_ms=latency_ms,
            total_results=len(results),
        )

    async def health_check(self) -> bool:
        """pgvector bağlantısını kontrol eder."""
        try:
            session = self._get_session()
            session.execute(text("SELECT 1"))
            session.close()
            logger.info("pgvector erişilebilir ✅")
            return True
        except Exception as e:
            logger.error("pgvector erişilemiyor: %s", e)
            return False


# Singleton factory
_vector_search_service: VectorSearchService | None = None


def get_vector_search_service() -> VectorSearchService:
    """VectorSearchService singleton döndürür."""
    global _vector_search_service
    if _vector_search_service is None:
        _vector_search_service = VectorSearchService()
    return _vector_search_service
