# Bu servis, LLM üretim sonrası halüsinasyon kontrolü yapar.
# Pivot v3: İkinci LLM pass ile doğrulama, HallucinationWarning kayıt, flagged span tespiti.

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field

from sqlalchemy.orm import Session

from app.models.core import (
    HallucinationWarning,
    LLMInteraction,
    ReportMetric,
)
from app.services.llm_client import get_llm_client

logger = logging.getLogger(__name__)


@dataclass
class FlaggedSpan:
    """Halüsinasyon şüphesi taşıyan metin parçası."""

    text: str
    reason: str
    severity: str = "warning"  # warning, critical
    start_offset: int | None = None
    end_offset: int | None = None


@dataclass
class HallucinationCheckResult:
    """Halüsinasyon kontrol sonucu."""

    has_hallucinations: bool
    flagged_spans: list[FlaggedSpan]
    confidence: float  # 0.0–1.0 arası güven skoru
    summary: str
    check_prompt: str
    check_response: str
    latency_ms: int = 0
    total_tokens: int = 0


# ── Prompt building ──────────────────────────────────────────────


def _build_checker_system_prompt() -> str:
    return """Sen bir ESG rapor doğrulama uzmanısın. Görevin, verilen rapor bölümünün halüsinasyon (uydurma veri, kaynaksız iddia) içerip içermediğini kontrol etmektir.

## Kontrol Kriterleri
1. **Sayısal Doğruluk**: Metriklerde belirtilen değerlerle tutarlılık
2. **Kaynaksız İddialar**: Verilen Q&A veya metrik verisinde karşılığı olmayan önemli iddialar
3. **Abartılı/Yanıltıcı İfadeler**: Gerçekleri çarpıtan veya abartılı yorumlar
4. **Uydurma Detaylar**: Verilen kaynaklarda bulunmayan spesifik tarih, isim, rakam
5. **Mantıksal Tutarsızlıklar**: Bölüm içi çelişkiler

## Yanıt Formatı (JSON)
{
  "has_hallucinations": true/false,
  "confidence": 0.0-1.0,
  "summary": "Kısa genel değerlendirme",
  "flagged_spans": [
    {
      "text": "Şüpheli metin parçası",
      "reason": "Neden şüpheli olduğu",
      "severity": "warning" veya "critical"
    }
  ]
}

Eğer hiç sorun yoksa:
{
  "has_hallucinations": false,
  "confidence": 0.95,
  "summary": "Bölüm, verilen verilerle tutarlıdır.",
  "flagged_spans": []
}
"""


def _build_checker_user_prompt(
    *,
    section_content: str,
    metric_summary: str,
    qa_summary: str,
) -> str:
    return f"""Aşağıdaki rapor bölümünü kontrol et.

## Rapor Bölümü İçeriği
{section_content}

## Mevcut Metrik Verileri
{metric_summary}

## Mevcut Q&A Verileri
{qa_summary}

Yukarıdaki kaynak verilerle karşılaştırarak bölümü değerlendir.
Halüsinasyon veya kaynaksız iddia varsa flagle.
Yanıtını JSON formatında ver."""


def _build_metric_summary(metrics: list[ReportMetric]) -> str:
    """Metrik listesinin özet string'i."""
    if not metrics:
        return "Metrik verisi yok."

    lines = []
    for m in metrics:
        val = ""
        if m.value_numeric is not None:
            val = f"{m.value_numeric:,.2f}"
            if m.unit:
                val += f" {m.unit}"
        elif m.value_text:
            val = m.value_text
        else:
            val = "(değer yok)"
        lines.append(f"- {m.metric_code} ({m.display_name_tr}): {val}")

    return "\n".join(lines)


# ── Core check logic ────────────────────────────────────────────


async def check_hallucinations(
    *,
    section_content: str,
    metrics: list[ReportMetric],
    qa_context: str = "",
) -> HallucinationCheckResult:
    """
    Verilen bölüm içeriğini halüsinasyon açısından kontrol eder.

    Args:
        section_content: Kontrol edilecek bölüm metni
        metrics: Mevcut metrik verileri
        qa_context: İlgili Q&A özeti

    Returns:
        HallucinationCheckResult
    """
    metric_summary = _build_metric_summary(metrics)

    system_prompt = _build_checker_system_prompt()
    user_prompt = _build_checker_user_prompt(
        section_content=section_content,
        metric_summary=metric_summary,
        qa_summary=qa_context or "Q&A verisi yok.",
    )

    llm = get_llm_client()

    try:
        response = await llm.generate_json(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.1,  # düşük sıcaklık — tutarlı değerlendirme
            max_tokens=2048,
        )
    except Exception as e:
        logger.error("Halüsinasyon kontrolü hatası: %s", e)
        return HallucinationCheckResult(
            has_hallucinations=False,
            flagged_spans=[],
            confidence=0.0,
            summary=f"Kontrol yapılamadı: {e}",
            check_prompt=user_prompt,
            check_response="",
        )

    # JSON parse
    flagged_spans: list[FlaggedSpan] = []
    has_hallucinations = False
    confidence = 0.0
    summary = ""

    try:
        parsed = json.loads(response.content)
        has_hallucinations = bool(parsed.get("has_hallucinations", False))
        confidence = float(parsed.get("confidence", 0.5))
        summary = str(parsed.get("summary", ""))

        for span_data in parsed.get("flagged_spans", []):
            flagged_spans.append(
                FlaggedSpan(
                    text=str(span_data.get("text", "")),
                    reason=str(span_data.get("reason", "")),
                    severity=str(span_data.get("severity", "warning")),
                )
            )
    except (json.JSONDecodeError, KeyError, TypeError) as e:
        logger.warning("Halüsinasyon yanıtı parse edilemedi: %s", e)
        summary = f"Yanıt parse hatası. Ham yanıt: {response.content[:200]}"

    return HallucinationCheckResult(
        has_hallucinations=has_hallucinations,
        flagged_spans=flagged_spans,
        confidence=confidence,
        summary=summary,
        check_prompt=user_prompt,
        check_response=response.content,
        latency_ms=response.latency_ms,
        total_tokens=response.total_tokens,
    )


def persist_hallucination_warning(
    *,
    db: Session,
    report_section_id: str,
    section_version_id: str,
    report_draft_id: str | None,
    result: HallucinationCheckResult,
) -> HallucinationWarning:
    """
    Halüsinasyon kontrol sonucunu veritabanına kaydeder.

    Args:
        db: SQLAlchemy session
        report_section_id: İlgili section ID
        section_version_id: İlgili version ID
        report_draft_id: Opsiyonel draft ID (audit için)
        result: Kontrol sonucu

    Returns:
        Oluşturulan HallucinationWarning kaydı
    """
    warning = HallucinationWarning(
        report_section_id=report_section_id,
        section_version_id=section_version_id,
        has_hallucinations=result.has_hallucinations,
        flagged_spans=[
            {
                "text": span.text,
                "reason": span.reason,
                "severity": span.severity,
            }
            for span in result.flagged_spans
        ],
        check_prompt=result.check_prompt,
        check_response=result.check_response,
    )
    db.add(warning)

    # LLM interaction audit
    interaction = LLMInteraction(
        report_draft_id=report_draft_id,
        report_section_id=report_section_id,
        interaction_type="hallucination_check",
        model_name="(checker)",
        system_prompt=_build_checker_system_prompt()[:500],
        user_prompt=result.check_prompt[:1000],
        response_content=result.check_response[:2000],
        prompt_tokens=0,
        completion_tokens=0,
        total_tokens=result.total_tokens,
        latency_ms=result.latency_ms,
        status="completed",
    )
    db.add(interaction)

    db.flush()

    logger.info(
        "Halüsinasyon kaydı oluşturuldu: section=%s has_hallucinations=%s spans=%d",
        report_section_id,
        result.has_hallucinations,
        len(result.flagged_spans),
    )

    return warning
