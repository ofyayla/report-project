# Bu servis, rapor bölümlerini LLM ile toplu üretir.
# Pivot v3: vLLM üzerinden batch section generation, metric injection, Tiptap post-processing.

from __future__ import annotations

import logging
import re
import time
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.orm import Session

from app.models.core import (
    LLMInteraction,
    QuestionAnswerItem,
    QuestionAnswerSet,
    ReportDraft,
    ReportMetric,
    ReportSection,
    ReportSectionVersion,
    ReportTemplate,
)
from app.services.llm_client import LLMResponse, get_llm_client

logger = logging.getLogger(__name__)

# ── Metric injection pattern ────────────────────────────────────
# Rapor prompt'larında kullanılan placeholder: {{METRIC_CODE}}
# Üretim sonrası Tiptap metricReference node'una dönüştürülür.

METRIC_PLACEHOLDER_PATTERN = re.compile(r"\{\{([A-Z0-9_]+)\}\}")

# Tiptap metricReference node — ProseMirror JSON formatı
METRIC_NODE_TEMPLATE = (
    '<metric-ref code="{code}" value="{value}" unit="{unit}"></metric-ref>'
)


@dataclass
class SectionGenerationResult:
    """Tek bir section üretiminin sonucu."""

    section_code: str
    title: str
    raw_content: str
    processed_content: str
    metrics_injected: list[str]
    llm_response: LLMResponse
    success: bool = True
    error: str | None = None


@dataclass
class BatchGenerationResult:
    """Toplu section üretiminin sonucu."""

    sections: list[SectionGenerationResult]
    total_tokens: int = 0
    total_latency_ms: int = 0
    errors: list[str] = field(default_factory=list)

    @property
    def success_count(self) -> int:
        return sum(1 for s in self.sections if s.success)

    @property
    def failure_count(self) -> int:
        return sum(1 for s in self.sections if not s.success)


# ── Prompt building ──────────────────────────────────────────────


def _build_metric_context(metrics: list[ReportMetric]) -> str:
    """Metrik listesini prompt'a eklenecek formata çevirir."""
    if not metrics:
        return "Mevcut metrik verisi bulunmamaktadır."

    lines = ["Kullanılabilir Metrikler:"]
    for m in metrics:
        value_str = ""
        if m.metric_type == "numeric" and m.value_numeric is not None:
            value_str = f"{m.value_numeric:,.2f}"
            if m.unit:
                value_str += f" {m.unit}"
        elif m.value_text:
            value_str = m.value_text
        else:
            value_str = "(değer girilmemiş)"

        lines.append(f"  - {{{{{{{{ {m.metric_code} }}}}}}}} → {m.display_name_tr}: {value_str}")

    lines.append("")
    lines.append(
        "Metriklere referans verirken {{METRIC_CODE}} formatını kullanın. "
        "Örneğin: {{SCOPE2_EMISSIONS}}"
    )
    return "\n".join(lines)


def _build_qa_context(qa_items: list[QuestionAnswerItem]) -> str:
    """Q&A item'larını prompt'a eklenecek formata çevirir."""
    if not qa_items:
        return ""

    lines = ["İlgili Soru-Cevap Verileri:"]
    for item in qa_items:
        lines.append(f"  S: {item.question}")
        lines.append(f"  C: {item.answer}")
        lines.append("")

    return "\n".join(lines)


def _build_system_prompt(
    *,
    template: ReportTemplate,
    metric_context: str,
    qa_context: str,
    language: str,
) -> str:
    """Section generation için system prompt oluşturur."""
    base_prompt = template.system_prompt or _default_system_prompt(language)

    return f"""{base_prompt}

## Bölüm Bilgisi
Bölüm Kodu: {template.section_code}
Bölüm Başlığı: {template.section_title}
{f"Açıklama: {template.description}" if template.description else ""}

## Veri Kaynakları

{metric_context}

{qa_context}

## Kurallar
1. Yalnızca verilen metrik ve Q&A verilerine dayalı içerik üretin.
2. Olmayan bir veriyi uydurmayın — halüsinasyon kesinlikle yasaktır.
3. Metriklere referans verirken {{{{METRIC_CODE}}}} formatını kullanın.
4. Profesyonel, resmi bir dil kullanın.
5. Paragraflar arası mantıksal geçişler sağlayın.
""".strip()


def _default_system_prompt(language: str) -> str:
    """Template'te system_prompt tanımlı değilse kullanılan varsayılan."""
    if language == "en":
        return (
            "You are a professional ESG/sustainability report writer. "
            "Write formal, evidence-based content suitable for regulatory disclosure. "
            "Never invent data. Always reference provided metrics using {{METRIC_CODE}} placeholders."
        )
    return (
        "Profesyonel bir ESG/sürdürülebilirlik rapor yazarısınız. "
        "Düzenleyici açıklamaya uygun, kanıta dayalı, resmi içerik yazın. "
        "Asla veri uydurmayın. Metriklere {{METRIC_CODE}} placeholder'ları ile referans verin."
    )


def _build_user_prompt(template: ReportTemplate) -> str:
    """Section generation için user prompt oluşturur."""
    user_template = template.user_prompt_template or (
        f'"{template.section_title}" başlıklı bölümü yazın. '
        "Verilen metrik ve Q&A verilerini kullanarak kapsamlı, "
        "profesyonel bir rapor bölümü oluşturun."
    )
    return user_template


# ── Post-processing ──────────────────────────────────────────────


def _inject_metric_values(
    content: str,
    metric_map: dict[str, ReportMetric],
) -> tuple[str, list[str]]:
    """
    LLM çıktısındaki {{METRIC_CODE}} placeholder'larını
    HTML metric-ref etiketlerine dönüştürür.

    Returns:
        (processed_content, list_of_injected_codes)
    """
    injected: list[str] = []

    def replacer(match: re.Match[str]) -> str:
        code = match.group(1)
        metric = metric_map.get(code)
        if metric is None:
            logger.warning("Bilinmeyen metrik referansı: %s", code)
            return match.group(0)  # olduğu gibi bırak

        value_str = ""
        if metric.metric_type == "numeric" and metric.value_numeric is not None:
            value_str = f"{metric.value_numeric:,.2f}"
        elif metric.value_text:
            value_str = metric.value_text
        else:
            value_str = "–"

        injected.append(code)
        return METRIC_NODE_TEMPLATE.format(
            code=code,
            value=value_str,
            unit=metric.unit or "",
        )

    processed = METRIC_PLACEHOLDER_PATTERN.sub(replacer, content)
    return processed, injected


# ── Core generation logic ────────────────────────────────────────


async def generate_section(
    *,
    template: ReportTemplate,
    metrics: list[ReportMetric],
    qa_items: list[QuestionAnswerItem],
    language: str = "tr",
    temperature: float | None = None,
    max_tokens: int | None = None,
) -> SectionGenerationResult:
    """
    Tek bir rapor bölümü üretir.

    Args:
        template: Bölüm şablonu (prompt'lar, başlık vb.)
        metrics: Kullanılabilir metrikler
        qa_items: İlgili Q&A verileri
        language: Hedef dil (tr/en)
        temperature: LLM sıcaklığı
        max_tokens: Maksimum token

    Returns:
        SectionGenerationResult
    """
    metric_map = {m.metric_code: m for m in metrics}
    metric_context = _build_metric_context(metrics)
    qa_context = _build_qa_context(qa_items)

    system_prompt = _build_system_prompt(
        template=template,
        metric_context=metric_context,
        qa_context=qa_context,
        language=language,
    )
    user_prompt = _build_user_prompt(template)

    llm = get_llm_client()

    try:
        response = await llm.generate(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=temperature,
            max_tokens=max_tokens,
        )
    except Exception as e:
        logger.error("Section generation hatası: %s — %s", template.section_code, e)
        return SectionGenerationResult(
            section_code=template.section_code,
            title=template.section_title,
            raw_content="",
            processed_content="",
            metrics_injected=[],
            llm_response=LLMResponse(
                content="", model="", prompt_tokens=0,
                completion_tokens=0, total_tokens=0, latency_ms=0,
            ),
            success=False,
            error=str(e),
        )

    # Post-processing: metric injection
    processed_content, injected_codes = _inject_metric_values(
        response.content, metric_map
    )

    return SectionGenerationResult(
        section_code=template.section_code,
        title=template.section_title,
        raw_content=response.content,
        processed_content=processed_content,
        metrics_injected=injected_codes,
        llm_response=response,
    )


async def generate_sections_batch(
    *,
    db: Session,
    report_draft: ReportDraft,
    template_filter: list[str] | None = None,
) -> BatchGenerationResult:
    """
    Bir draft'ın tüm (veya belirli) bölümlerini toplu üretir.

    Args:
        db: SQLAlchemy session
        report_draft: Hedef rapor taslağı
        template_filter: Sadece bu section_code'lar üretilecek (None = hepsi)

    Returns:
        BatchGenerationResult
    """
    from sqlalchemy import select

    # Template'leri yükle
    template_query = (
        select(ReportTemplate)
        .where(
            ReportTemplate.tenant_id == report_draft.tenant_id,
            ReportTemplate.report_type == report_draft.report_type,
            ReportTemplate.language == report_draft.language,
            ReportTemplate.is_active == True,  # noqa: E712
        )
        .order_by(ReportTemplate.ordinal.asc())
    )
    if template_filter:
        template_query = template_query.where(
            ReportTemplate.section_code.in_(template_filter)
        )
    templates = list(db.scalars(template_query).all())

    if not templates:
        return BatchGenerationResult(
            sections=[],
            errors=["Bu draft için aktif template bulunamadı."],
        )

    # Metrikleri yükle
    metrics = list(
        db.scalars(
            select(ReportMetric).where(
                ReportMetric.report_draft_id == report_draft.id
            )
        ).all()
    )

    # Q&A item'larını yükle
    qa_sets = list(
        db.scalars(
            select(QuestionAnswerSet).where(
                QuestionAnswerSet.report_draft_id == report_draft.id
            )
        ).all()
    )
    qa_set_ids = [s.id for s in qa_sets]
    qa_items: list[QuestionAnswerItem] = []
    if qa_set_ids:
        qa_items = list(
            db.scalars(
                select(QuestionAnswerItem).where(
                    QuestionAnswerItem.qa_set_id.in_(qa_set_ids)
                )
            ).all()
        )

    # Section bazlı Q&A filtreleme için mapping oluştur
    section_qa_map: dict[str, list[QuestionAnswerItem]] = {}
    for item in qa_items:
        if item.section_mapping:
            for code in item.section_mapping:
                section_qa_map.setdefault(code, []).append(item)

    # Üretim
    results: list[SectionGenerationResult] = []
    total_tokens = 0
    total_latency = 0
    errors: list[str] = []

    for template in templates:
        # Bu section'a ait Q&A'ları filtrele
        relevant_qa = section_qa_map.get(template.section_code, qa_items[:10])

        result = await generate_section(
            template=template,
            metrics=metrics,
            qa_items=relevant_qa,
            language=report_draft.language,
        )
        results.append(result)

        total_tokens += result.llm_response.total_tokens
        total_latency += result.llm_response.latency_ms

        if not result.success:
            errors.append(f"{result.section_code}: {result.error}")
            continue

        # LLM interaction audit kaydı
        interaction = LLMInteraction(
            report_draft_id=report_draft.id,
            interaction_type="section_generation",
            model_name=result.llm_response.model,
            system_prompt="(see template)",
            user_prompt=_build_user_prompt(template),
            response_content=result.raw_content,
            prompt_tokens=result.llm_response.prompt_tokens,
            completion_tokens=result.llm_response.completion_tokens,
            total_tokens=result.llm_response.total_tokens,
            latency_ms=result.llm_response.latency_ms,
            status="completed",
        )
        db.add(interaction)

        logger.info(
            "Section üretildi: %s — %d token, %dms, %d metrik enjekte",
            result.section_code,
            result.llm_response.total_tokens,
            result.llm_response.latency_ms,
            len(result.metrics_injected),
        )

    db.flush()

    return BatchGenerationResult(
        sections=results,
        total_tokens=total_tokens,
        total_latency_ms=total_latency,
        errors=errors,
    )
