# Bu modül, LLM görevlerini ARQ worker üzerinde asenkron çalıştırır.
# Pivot v3: Section generation, Hallucination check.

from __future__ import annotations

import asyncio
import logging
import sys
from pathlib import Path
from typing import Any

from arq.worker import Retry

from worker.core.settings import settings

logger = logging.getLogger(__name__)


def _ensure_api_path() -> None:
    """API modüllerine erişim için sys.path ayarlar."""
    repo_root = Path(__file__).resolve().parents[3]
    api_root = repo_root / "apps" / "api"
    if str(api_root) not in sys.path:
        sys.path.insert(0, str(api_root))


def _compute_defer_seconds(job_try: int, base_seconds: int, max_defer_seconds: int) -> int:
    exponent = max(0, job_try - 1)
    defer_seconds = base_seconds * (2**exponent)
    return min(defer_seconds, max_defer_seconds)


# ── Section Generation Job ─────────────────────────────────────────


async def _run_section_generation_sync(report_draft_id: str, section_codes: list[str] | None) -> dict[str, Any]:
    _ensure_api_path()

    from app.db.session import SessionLocal
    from app.models.core import ReportDraft
    from app.services.section_generator import generate_sections_batch

    with SessionLocal() as db:
        draft = db.get(ReportDraft, report_draft_id)
        if not draft:
            raise ValueError(f"ReportDraft bulunamadı: {report_draft_id}")

        # Async fonksiyonu senkron DB session context'i içinde run etmek için event loop kullanılır.
        # DB çağrıları asyncio thread'inde bloklamamak için genelde async pg kullanırız
        # ancak mevcut worker yapısında SessionLocal (senkron) kullanıldığı için wrapper yapıyoruz.
        try:
            loop = asyncio.get_event_loop()
        except RuntimeError:
            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)

        # Batch generation
        result = loop.run_until_complete(
            generate_sections_batch(
                db=db,
                report_draft=draft,
                template_filter=section_codes,
            )
        )

        return {
            "status": "completed",
            "job": "run_section_generation_job",
            "report_draft_id": report_draft_id,
            "success_count": result.success_count,
            "failure_count": result.failure_count,
            "total_tokens": result.total_tokens,
            "total_latency_ms": result.total_latency_ms,
            "errors": result.errors,
        }


async def run_section_generation_job(
    ctx: dict[str, Any],
    payload: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Rapor bölümlerini batch olarak üretir."""
    job_payload = payload or {}
    report_draft_id = str(job_payload.get("report_draft_id", "")).strip()
    section_codes = job_payload.get("section_codes")

    if not report_draft_id:
        raise ValueError("Payload içinde report_draft_id eksik.")

    job_try = int(ctx.get("job_try", 1))
    max_retries = 3

    try:
        return await asyncio.to_thread(_run_section_generation_sync, report_draft_id, section_codes)
    except ValueError as e:
        raise e
    except Exception as exc:
        message = str(exc)
        logger.error("Section generation hatası: %s", message)
        if job_try < max_retries:
            defer_seconds = _compute_defer_seconds(job_try, base_seconds=5, max_defer_seconds=45)
            raise Retry(defer=defer_seconds) from exc
        raise RuntimeError(f"Section generation retry exhausted: {message}") from exc


# ── Hallucination Check Job ────────────────────────────────────────


async def _run_hallucination_check_sync(
    report_section_id: str,
    section_version_id: str,
    content: str,
) -> dict[str, Any]:
    _ensure_api_path()

    from sqlalchemy import select
    from app.db.session import SessionLocal
    from app.models.core import ReportMetric, ReportSection
    from app.services.hallucination_checker import check_hallucinations, persist_hallucination_warning

    with SessionLocal() as db:
        section = db.get(ReportSection, report_section_id)
        if not section:
            raise ValueError(f"ReportSection bulunamadı: {report_section_id}")

        # İlgili metrikleri çek (Pivot v3: şu an draft bazlı)
        # TODO: report_run -> draft migration tamamlanınca draft_id üzerinden filtrele
        metrics = db.scalars(select(ReportMetric)).all()

        try:
            loop = asyncio.get_event_loop()
        except RuntimeError:
            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)

        result = loop.run_until_complete(
            check_hallucinations(
                section_content=content,
                metrics=list(metrics),
                qa_context="",  # Worker üzerinde context sınırlı, opsiyonel bırakıyoruz
            )
        )

        warning = persist_hallucination_warning(
            db=db,
            report_section_id=report_section_id,
            section_version_id=section_version_id,
            report_draft_id=None,
            result=result,
        )

        return {
            "status": "completed",
            "job": "run_hallucination_check_job",
            "report_section_id": report_section_id,
            "has_hallucinations": result.has_hallucinations,
            "warning_id": warning.id,
        }


async def run_hallucination_check_job(
    ctx: dict[str, Any],
    payload: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Bir bölüm üretildikten sonra asenkron halüsinasyon kontrolü yapar."""
    job_payload = payload or {}
    report_section_id = str(job_payload.get("report_section_id", "")).strip()
    section_version_id = str(job_payload.get("section_version_id", "")).strip()
    content = str(job_payload.get("content", "")).strip()

    if not report_section_id or not section_version_id or not content:
        raise ValueError("Payload içinde eksik argümanlar var.")

    job_try = int(ctx.get("job_try", 1))
    max_retries = 3

    try:
        return await asyncio.to_thread(
            _run_hallucination_check_sync,
            report_section_id,
            section_version_id,
            content,
        )
    except ValueError as e:
        raise e
    except Exception as exc:
        message = str(exc)
        logger.error("Hallucination check hatası: %s", message)
        if job_try < max_retries:
            defer_seconds = _compute_defer_seconds(job_try, base_seconds=5, max_defer_seconds=45)
            raise Retry(defer=defer_seconds) from exc
        raise RuntimeError(f"Hallucination check retry exhausted: {message}") from exc


# ── Translation Job (Placeholder) ──────────────────────────────────


async def run_translation_job(
    ctx: dict[str, Any],
    payload: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Bölümleri başka bir dile çevirir. (İleride implemente edilecek)"""
    return {"status": "skipped", "reason": "not_implemented"}
