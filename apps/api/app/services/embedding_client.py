# Bu servis, Jina Embedding v4 endpoint'ine bağlanan embedding istemcisini sağlar.
# Pivot v3: Text ve image embedding'ler bu client üzerinden yapılır.

from __future__ import annotations

import base64
import logging
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx

from app.core.settings import settings

logger = logging.getLogger(__name__)


@dataclass
class EmbeddingResult:
    """Tek bir embedding işleminin sonucunu taşır."""

    vectors: list[list[float]]
    model: str
    latency_ms: int
    dimensions: int
    input_count: int


@dataclass
class EmbeddingClient:
    """
    Jina Embedding v4 endpoint'ine bağlanan multimodal embedding istemcisi.

    Kullanım:
        client = get_embedding_client()
        result = await client.embed_texts(["Merhaba dünya!", "Scope 2 emisyonları"])
    """

    base_url: str = field(default_factory=lambda: settings.jina_embedding_base)
    model: str = field(default_factory=lambda: settings.jina_embedding_model)
    timeout: int = field(default_factory=lambda: settings.jina_embedding_timeout_seconds)

    _client: httpx.AsyncClient | None = field(default=None, init=False, repr=False)

    @property
    def client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                base_url=self.base_url,
                timeout=float(self.timeout),
            )
        return self._client

    async def embed_text_single(self, text: str) -> EmbeddingResult:
        """Tek bir metni embed eder."""
        payload = {"model": self.model, "prompt": text}

        start_time = time.monotonic()
        resp = await self.client.post("/embed/text", json=payload)
        resp.raise_for_status()
        latency_ms = int((time.monotonic() - start_time) * 1000)

        data = resp.json()
        vectors = [data.get("embedding", data.get("data", []))]
        dim = len(vectors[0]) if vectors and vectors[0] else 0

        logger.info(
            "Text embedding tamamlandı: dim=%d latency=%dms",
            dim,
            latency_ms,
        )

        return EmbeddingResult(
            vectors=vectors,
            model=self.model,
            latency_ms=latency_ms,
            dimensions=dim,
            input_count=1,
        )

    async def embed_texts(self, texts: list[str]) -> EmbeddingResult:
        """Birden fazla metni batch olarak embed eder."""
        payload = {"model": self.model, "texts": texts}

        start_time = time.monotonic()
        resp = await self.client.post("/embed/text", json=payload)
        resp.raise_for_status()
        latency_ms = int((time.monotonic() - start_time) * 1000)

        data = resp.json()
        vectors = data.get("embeddings", data.get("data", []))
        dim = len(vectors[0]) if vectors else 0

        logger.info(
            "Batch text embedding tamamlandı: count=%d dim=%d latency=%dms",
            len(texts),
            dim,
            latency_ms,
        )

        return EmbeddingResult(
            vectors=vectors,
            model=self.model,
            latency_ms=latency_ms,
            dimensions=dim,
            input_count=len(texts),
        )

    async def embed_images(
        self,
        queries: list[str],
        image_paths: list[str],
    ) -> EmbeddingResult:
        """
        Image + text query embedding yapar.

        Args:
            queries: Metin sorguları listesi
            image_paths: Dosya yolları listesi (jpg, png, vb.)
        """

        def _image_to_base64(path: str) -> str:
            raw = Path(path).read_bytes()
            b64 = base64.b64encode(raw).decode("utf-8")
            ext = Path(path).suffix.lstrip(".")
            return f"data:image/{ext};base64,{b64}"

        images_b64 = [_image_to_base64(p) for p in image_paths]
        payload: dict[str, Any] = {
            "model": self.model,
            "queries": queries,
            "images_base64": images_b64,
        }

        start_time = time.monotonic()
        resp = await self.client.post("/embed/image", json=payload)
        resp.raise_for_status()
        latency_ms = int((time.monotonic() - start_time) * 1000)

        data = resp.json()
        vectors = data.get("embeddings", data.get("data", []))
        dim = len(vectors[0]) if vectors else 0

        logger.info(
            "Image embedding tamamlandı: queries=%d images=%d latency=%dms",
            len(queries),
            len(image_paths),
            latency_ms,
        )

        return EmbeddingResult(
            vectors=vectors,
            model=self.model,
            latency_ms=latency_ms,
            dimensions=dim,
            input_count=len(queries) + len(image_paths),
        )

    async def health_check(self) -> bool:
        """Jina Embedding endpoint'inin erişilebilirliğini kontrol eder."""
        try:
            resp = await self.client.get("/health")
            ok = resp.status_code < 400
            logger.info("Jina Embedding %s", "erişilebilir ✅" if ok else "erişilemiyor ❌")
            return ok
        except Exception as e:
            logger.error("Jina Embedding erişilemiyor: %s", e)
            return False

    async def close(self) -> None:
        """Client bağlantısını kapatır."""
        if self._client is not None:
            await self._client.aclose()
            self._client = None


# Singleton factory
_embedding_client: EmbeddingClient | None = None


def get_embedding_client() -> EmbeddingClient:
    """EmbeddingClient singleton döndürür."""
    global _embedding_client
    if _embedding_client is None:
        _embedding_client = EmbeddingClient()
    return _embedding_client
