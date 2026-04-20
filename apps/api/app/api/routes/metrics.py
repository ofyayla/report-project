# Bu route, metrics uc noktasinin HTTP giris katmanini tanimlar.
# Pivot v3: ReportMetric CRUD, computed metrics, revision history, batch import.

from __future__ import annotations

import logging
import re
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_roles
from app.db.session import get_db
from app.models.core import MetricRevision, ReportDraft, ReportMetric
from app.schemas.auth import CurrentUser
from app.schemas.metrics import (
    ComputeMetricsRequest,
    ComputeMetricsResponse,
    MetricBatchImportRequest,
    MetricBatchImportResponse,
    MetricCreateRequest,
    MetricListResponse,
    MetricResponse,
    MetricRevisionListResponse,
    MetricRevisionResponse,
    MetricUpdateRequest,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/metrics", tags=["metrics"])

METRIC_MUTATION_ROLES = ("admin", "editor")
METRIC_READ_ROLES = ("admin", "editor", "reviewer", "viewer")


# ── Helpers ──────────────────────────────────────────────────────


def _format_metric_value(metric: ReportMetric) -> str | None:
    """Metrik değerini formatlı string olarak döndürür."""
    if metric.metric_type == "numeric" and metric.value_numeric is not None:
        spec = metric.format_spec_tr or "#,##0.##"
        try:
            if "%" in spec:
                return f"%{metric.value_numeric:.1f}"
            if "#,##0" in spec:
                if metric.value_numeric == int(metric.value_numeric):
                    formatted = f"{int(metric.value_numeric):,}"
                else:
                    formatted = f"{metric.value_numeric:,.2f}"
                return f"{formatted} {metric.unit or ''}".strip()
            return f"{metric.value_numeric} {metric.unit or ''}".strip()
        except Exception:
            return str(metric.value_numeric)
    if metric.metric_type == "text" and metric.value_text is not None:
        return metric.value_text
    if metric.metric_type == "date" and metric.value_date is not None:
        return metric.value_date.strftime("%d.%m.%Y")
    if metric.metric_type == "computed" and metric.value_numeric is not None:
        return f"{metric.value_numeric:,.2f} {metric.unit or ''}".strip()
    return None


def _to_metric_response(metric: ReportMetric) -> MetricResponse:
    return MetricResponse(
        id=metric.id,
        report_draft_id=metric.report_draft_id,
        metric_code=metric.metric_code,
        display_name_tr=metric.display_name_tr,
        display_name_en=metric.display_name_en,
        metric_type=metric.metric_type,
        unit=metric.unit,
        value_numeric=metric.value_numeric,
        value_text=metric.value_text,
        value_date=metric.value_date.isoformat() if metric.value_date else None,
        format_spec_tr=metric.format_spec_tr,
        format_spec_en=metric.format_spec_en,
        formula=metric.formula,
        depends_on_metric_ids=metric.depends_on_metric_ids,
        metadata_json=metric.metadata_json,
        display_value=_format_metric_value(metric),
        created_at=metric.created_at.isoformat(),
        updated_at=metric.updated_at.isoformat(),
    )


def _to_revision_response(rev: MetricRevision) -> MetricRevisionResponse:
    return MetricRevisionResponse(
        id=rev.id,
        metric_id=rev.metric_id,
        changed_by_user_id=rev.changed_by_user_id,
        previous_value_numeric=rev.previous_value_numeric,
        previous_value_text=rev.previous_value_text,
        new_value_numeric=rev.new_value_numeric,
        new_value_text=rev.new_value_text,
        reason=rev.reason,
        created_at=rev.created_at.isoformat(),
    )


def _require_draft(db: Session, draft_id: str) -> ReportDraft:
    draft = db.get(ReportDraft, draft_id)
    if draft is None:
        raise HTTPException(status_code=404, detail="Report draft not found.")
    return draft


def _evaluate_formula(
    formula: str,
    metric_map: dict[str, ReportMetric],
) -> float | None:
    """
    Basit formül değerlendirmesi yapar.
    Formül formatı: {METRIC_CODE} operatörleri ile aritmetik ifade.
    Örn: "{SCOPE1_EMISSIONS} + {SCOPE2_EMISSIONS}"
    """
    if not formula:
        return None

    expression = formula
    codes_used = re.findall(r"\{([^}]+)\}", formula)

    for code in codes_used:
        metric = metric_map.get(code)
        if metric is None or metric.value_numeric is None:
            logger.warning("Formül hesaplanamadı: %s eksik — %s", code, formula)
            return None
        expression = expression.replace(f"{{{code}}}", str(metric.value_numeric))

    # Güvenli değerlendirme — sadece aritmetik operatörler
    allowed_chars = set("0123456789.+-*/() ")
    if not all(c in allowed_chars for c in expression):
        logger.error("Güvenli olmayan formül ifadesi: %s", expression)
        return None

    try:
        result = eval(expression)  # noqa: S307 — kontrollü güvenli ifade
        return float(result)
    except Exception as e:
        logger.error("Formül hesaplama hatası: %s — %s", expression, e)
        return None


# ── Metric CRUD ──────────────────────────────────────────────────


@router.get("/", response_model=MetricListResponse, status_code=status.HTTP_200_OK)
async def list_metrics(
    report_draft_id: str = Query(min_length=1),
    metric_type: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=128),
    user: CurrentUser = Depends(require_roles(*METRIC_READ_ROLES)),
    db: Session = Depends(get_db),
) -> MetricListResponse:
    """Bir draft'a ait tüm metrikleri listeler."""
    _ = user
    _require_draft(db, report_draft_id)

    query = (
        select(ReportMetric)
        .where(ReportMetric.report_draft_id == report_draft_id)
        .order_by(ReportMetric.metric_code.asc())
    )

    if metric_type:
        query = query.where(ReportMetric.metric_type == metric_type)

    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        query = query.where(
            ReportMetric.metric_code.ilike(term)
            | ReportMetric.display_name_tr.ilike(term)
        )

    metrics = db.scalars(query).all()
    return MetricListResponse(
        items=[_to_metric_response(m) for m in metrics],
        total=len(metrics),
    )


@router.get("/{metric_id}", response_model=MetricResponse, status_code=status.HTTP_200_OK)
async def get_metric(
    metric_id: str,
    user: CurrentUser = Depends(require_roles(*METRIC_READ_ROLES)),
    db: Session = Depends(get_db),
) -> MetricResponse:
    """Tek bir metrik detayını döndürür."""
    _ = user
    metric = db.get(ReportMetric, metric_id)
    if metric is None:
        raise HTTPException(status_code=404, detail="Metric not found.")
    return _to_metric_response(metric)


@router.post("/", response_model=MetricResponse, status_code=status.HTTP_201_CREATED)
async def create_metric(
    payload: MetricCreateRequest,
    user: CurrentUser = Depends(require_roles(*METRIC_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> MetricResponse:
    """Yeni metrik oluşturur."""
    _ = user
    _require_draft(db, payload.report_draft_id)

    # Aynı code kontrolü
    existing = db.scalar(
        select(ReportMetric).where(
            ReportMetric.report_draft_id == payload.report_draft_id,
            ReportMetric.metric_code == payload.metric_code.strip(),
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=409,
            detail=f"Metric code '{payload.metric_code}' zaten bu draft'ta mevcut.",
        )

    metric = ReportMetric(
        report_draft_id=payload.report_draft_id,
        metric_code=payload.metric_code.strip().upper(),
        display_name_tr=payload.display_name_tr.strip(),
        display_name_en=payload.display_name_en.strip() if payload.display_name_en else None,
        metric_type=payload.metric_type,
        unit=payload.unit,
        value_numeric=payload.value_numeric,
        value_text=payload.value_text,
        value_date=date.fromisoformat(payload.value_date) if payload.value_date else None,
        format_spec_tr=payload.format_spec_tr,
        format_spec_en=payload.format_spec_en,
        formula=payload.formula,
        depends_on_metric_ids=payload.depends_on_metric_ids,
        metadata_json=payload.metadata_json,
    )
    db.add(metric)
    db.commit()
    db.refresh(metric)
    return _to_metric_response(metric)


@router.patch("/{metric_id}", response_model=MetricResponse, status_code=status.HTTP_200_OK)
async def update_metric(
    metric_id: str,
    payload: MetricUpdateRequest,
    user: CurrentUser = Depends(require_roles(*METRIC_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> MetricResponse:
    """
    Metrik günceller. Değer değişikliği varsa otomatik revision oluşturur.
    """
    _ = user
    metric = db.get(ReportMetric, metric_id)
    if metric is None:
        raise HTTPException(status_code=404, detail="Metric not found.")

    # Değer değişikliği varsa revision oluştur
    value_changed = False
    prev_numeric = metric.value_numeric
    prev_text = metric.value_text

    if payload.value_numeric is not None and payload.value_numeric != metric.value_numeric:
        value_changed = True
    if payload.value_text is not None and payload.value_text != metric.value_text:
        value_changed = True

    # Alanları güncelle
    if payload.display_name_tr is not None:
        metric.display_name_tr = payload.display_name_tr.strip()
    if payload.display_name_en is not None:
        metric.display_name_en = payload.display_name_en.strip()
    if payload.metric_type is not None:
        metric.metric_type = payload.metric_type
    if payload.unit is not None:
        metric.unit = payload.unit
    if payload.value_numeric is not None:
        metric.value_numeric = payload.value_numeric
    if payload.value_text is not None:
        metric.value_text = payload.value_text
    if payload.value_date is not None:
        metric.value_date = date.fromisoformat(payload.value_date) if payload.value_date else None
    if payload.format_spec_tr is not None:
        metric.format_spec_tr = payload.format_spec_tr
    if payload.format_spec_en is not None:
        metric.format_spec_en = payload.format_spec_en
    if payload.formula is not None:
        metric.formula = payload.formula
    if payload.depends_on_metric_ids is not None:
        metric.depends_on_metric_ids = payload.depends_on_metric_ids
    if payload.metadata_json is not None:
        metric.metadata_json = payload.metadata_json

    if value_changed:
        revision = MetricRevision(
            metric_id=metric.id,
            previous_value_numeric=prev_numeric,
            previous_value_text=prev_text,
            new_value_numeric=metric.value_numeric,
            new_value_text=metric.value_text,
            reason=payload.revision_reason,
        )
        db.add(revision)

    db.commit()
    db.refresh(metric)
    return _to_metric_response(metric)


@router.delete("/{metric_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_metric(
    metric_id: str,
    user: CurrentUser = Depends(require_roles(*METRIC_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> None:
    """Metriği ve revizyon geçmişini siler."""
    _ = user
    metric = db.get(ReportMetric, metric_id)
    if metric is None:
        raise HTTPException(status_code=404, detail="Metric not found.")
    db.delete(metric)
    db.commit()


# ── Revision History ─────────────────────────────────────────────


@router.get(
    "/{metric_id}/revisions",
    response_model=MetricRevisionListResponse,
    status_code=status.HTTP_200_OK,
)
async def list_metric_revisions(
    metric_id: str,
    user: CurrentUser = Depends(require_roles(*METRIC_READ_ROLES)),
    db: Session = Depends(get_db),
) -> MetricRevisionListResponse:
    """Bir metriğin değer değişiklik geçmişini listeler."""
    _ = user
    metric = db.get(ReportMetric, metric_id)
    if metric is None:
        raise HTTPException(status_code=404, detail="Metric not found.")

    revisions = db.scalars(
        select(MetricRevision)
        .where(MetricRevision.metric_id == metric_id)
        .order_by(MetricRevision.created_at.desc())
    ).all()

    return MetricRevisionListResponse(
        items=[_to_revision_response(r) for r in revisions],
        total=len(revisions),
    )


# ── Computed Metrics ─────────────────────────────────────────────


@router.post(
    "/compute",
    response_model=ComputeMetricsResponse,
    status_code=status.HTTP_200_OK,
)
async def compute_metrics(
    payload: ComputeMetricsRequest,
    user: CurrentUser = Depends(require_roles(*METRIC_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> ComputeMetricsResponse:
    """
    Computed metrikleri formüllerine göre yeniden hesaplar.
    Bağımlılık sırasına göre topolojik sıralama yapar.
    """
    _ = user
    _require_draft(db, payload.report_draft_id)

    # Tüm metrikleri yükle
    all_metrics = db.scalars(
        select(ReportMetric).where(
            ReportMetric.report_draft_id == payload.report_draft_id
        )
    ).all()

    metric_map: dict[str, ReportMetric] = {m.metric_code: m for m in all_metrics}

    # Hesaplanacak metrikleri belirle
    to_compute = [
        m for m in all_metrics
        if m.metric_type == "computed"
        and m.formula
        and (payload.metric_codes is None or m.metric_code in payload.metric_codes)
    ]

    computed_count = 0
    errors: list[str] = []

    # Topolojik sıralama — basit iteratif yaklaşım (max 10 iterasyon)
    remaining = list(to_compute)
    for _ in range(10):
        if not remaining:
            break
        still_remaining = []
        for metric in remaining:
            result = _evaluate_formula(metric.formula, metric_map)
            if result is not None:
                prev_val = metric.value_numeric
                metric.value_numeric = result
                computed_count += 1

                # Değişiklik varsa revision
                if prev_val != result:
                    revision = MetricRevision(
                        metric_id=metric.id,
                        previous_value_numeric=prev_val,
                        new_value_numeric=result,
                        reason="Computed metric auto-calculation",
                    )
                    db.add(revision)
            else:
                still_remaining.append(metric)
        remaining = still_remaining

    for metric in remaining:
        errors.append(f"{metric.metric_code}: formül hesaplanamadı — {metric.formula}")

    db.commit()

    return ComputeMetricsResponse(
        computed_count=computed_count,
        errors=errors,
    )


# ── Batch Import ─────────────────────────────────────────────────


@router.post(
    "/batch-import",
    response_model=MetricBatchImportResponse,
    status_code=status.HTTP_200_OK,
)
async def batch_import_metrics(
    payload: MetricBatchImportRequest,
    user: CurrentUser = Depends(require_roles(*METRIC_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> MetricBatchImportResponse:
    """
    Toplu metrik import/upsert yapar.
    Mevcut metric_code varsa günceller, yoksa oluşturur.
    """
    _ = user
    _require_draft(db, payload.report_draft_id)

    existing_metrics = db.scalars(
        select(ReportMetric).where(
            ReportMetric.report_draft_id == payload.report_draft_id
        )
    ).all()
    existing_map = {m.metric_code: m for m in existing_metrics}

    created = 0
    updated = 0
    errors: list[str] = []

    for item in payload.items:
        code = item.metric_code.strip().upper()
        try:
            if code in existing_map:
                # Update
                metric = existing_map[code]
                metric.display_name_tr = item.display_name_tr.strip()
                if item.display_name_en:
                    metric.display_name_en = item.display_name_en.strip()
                metric.metric_type = item.metric_type
                if item.unit is not None:
                    metric.unit = item.unit
                if item.value_numeric is not None:
                    metric.value_numeric = item.value_numeric
                if item.value_text is not None:
                    metric.value_text = item.value_text
                if item.formula is not None:
                    metric.formula = item.formula
                updated += 1
            else:
                # Create
                metric = ReportMetric(
                    report_draft_id=payload.report_draft_id,
                    metric_code=code,
                    display_name_tr=item.display_name_tr.strip(),
                    display_name_en=item.display_name_en.strip() if item.display_name_en else None,
                    metric_type=item.metric_type,
                    unit=item.unit,
                    value_numeric=item.value_numeric,
                    value_text=item.value_text,
                    formula=item.formula,
                )
                db.add(metric)
                created += 1
        except Exception as e:
            errors.append(f"{code}: {e}")

    db.commit()

    return MetricBatchImportResponse(
        created=created,
        updated=updated,
        errors=errors,
    )
