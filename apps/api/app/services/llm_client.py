# Bu servis, lokal vLLM endpoint'ine OpenAI-compatible async istemci sağlar.
# Pivot v3: Tüm LLM çağrıları bu client üzerinden yapılır.

from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from typing import Any

from openai import AsyncOpenAI

from app.core.settings import settings

logger = logging.getLogger(__name__)


@dataclass
class LLMResponse:
    """Tek bir LLM çağrısının sonucunu taşır."""

    content: str
    model: str
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    latency_ms: int
    finish_reason: str | None = None
    raw_response: dict[str, Any] | None = None


@dataclass
class LLMClient:
    """
    vLLM endpoint'ine bağlanan OpenAI-compatible async istemci.

    Kullanım:
        client = get_llm_client()
        response = await client.generate(
            system_prompt="Sen bir rapor yazarısın.",
            user_prompt="Scope 2 emisyon bölümünü yaz.",
        )
    """

    base_url: str = field(default_factory=lambda: settings.vllm_base_url)
    model: str = field(default_factory=lambda: settings.vllm_model_name)
    api_key: str = field(default_factory=lambda: settings.vllm_api_key)
    timeout: int = field(default_factory=lambda: settings.vllm_timeout_seconds)
    max_tokens: int = field(default_factory=lambda: settings.vllm_max_tokens)
    temperature: float = field(default_factory=lambda: settings.vllm_temperature)

    _client: AsyncOpenAI | None = field(default=None, init=False, repr=False)

    @property
    def client(self) -> AsyncOpenAI:
        if self._client is None:
            self._client = AsyncOpenAI(
                base_url=self.base_url,
                api_key=self.api_key,
                timeout=float(self.timeout),
            )
        return self._client

    async def generate(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        temperature: float | None = None,
        max_tokens: int | None = None,
        response_format: dict[str, str] | None = None,
    ) -> LLMResponse:
        """
        Tek bir LLM generation çağrısı yapar.

        Args:
            system_prompt: Sistem prompt'u (roller, kurallar, metrik listesi vb.)
            user_prompt: Kullanıcı prompt'u (bölüm talebi, soru vb.)
            temperature: Üretim sıcaklığı (None ise default kullanılır)
            max_tokens: Maksimum token sayısı (None ise default kullanılır)
            response_format: Yanıt formatı (örn. {"type": "json_object"})

        Returns:
            LLMResponse: Üretilen içerik ve metadata
        """
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ]

        kwargs: dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature if temperature is not None else self.temperature,
            "max_tokens": max_tokens or self.max_tokens,
        }
        if response_format:
            kwargs["response_format"] = response_format

        start_time = time.monotonic()

        completion = await self.client.chat.completions.create(**kwargs)

        latency_ms = int((time.monotonic() - start_time) * 1000)

        choice = completion.choices[0]
        usage = completion.usage

        logger.info(
            "LLM generation tamamlandı: model=%s tokens=%d latency=%dms",
            self.model,
            usage.total_tokens if usage else 0,
            latency_ms,
        )

        return LLMResponse(
            content=choice.message.content or "",
            model=completion.model,
            prompt_tokens=usage.prompt_tokens if usage else 0,
            completion_tokens=usage.completion_tokens if usage else 0,
            total_tokens=usage.total_tokens if usage else 0,
            latency_ms=latency_ms,
            finish_reason=choice.finish_reason,
        )

    async def generate_json(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        temperature: float | None = None,
        max_tokens: int | None = None,
    ) -> LLMResponse:
        """JSON formatında yanıt üretir (hallucination check vb. için)."""
        return await self.generate(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=temperature,
            max_tokens=max_tokens,
            response_format={"type": "json_object"},
        )

    async def health_check(self) -> bool:
        """vLLM endpoint'inin erişilebilirliğini kontrol eder."""
        try:
            models = await self.client.models.list()
            available = [m.id for m in models.data]
            logger.info("vLLM erişilebilir. Modeller: %s", available)
            return len(available) > 0
        except Exception as e:
            logger.error("vLLM erişilemiyor: %s", e)
            return False

    async def close(self) -> None:
        """Client bağlantısını kapatır."""
        if self._client is not None:
            await self._client.close()
            self._client = None


# Singleton factory
_llm_client: LLMClient | None = None


def get_llm_client() -> LLMClient:
    """LLMClient singleton döndürür."""
    global _llm_client
    if _llm_client is None:
        _llm_client = LLMClient()
    return _llm_client
