# Bu sema dosyasi, metric system icin API veri sozlesmelerini tanimlar.

from __future__ import annotations

from pydantic import BaseModel, Field


# ── ReportMetric ─────────────────────────────────────────────────


class MetricCreateRequest(BaseModel):
    report_draft_id: str = Field(min_length=1)
    metric_code: str = Field(min_length=1, max_length=128)
    display_name_tr: str = Field(min_length=1, max_length=255)
    display_name_en: str | None = None
    metric_type: str = Field(
        default="numeric", pattern="^(numeric|text|date|computed)$"
    )
    unit: str | None = Field(default=None, max_length=64)
    value_numeric: float | None = None
    value_text: str | None = None
    value_date: str | None = None
    format_spec_tr: str | None = Field(default=None, max_length=128)
    format_spec_en: str | None = Field(default=None, max_length=128)
    formula: str | None = None
    depends_on_metric_ids: list[str] | None = None
    metadata_json: dict | None = None


class MetricUpdateRequest(BaseModel):
    display_name_tr: str | None = None
    display_name_en: str | None = None
    metric_type: str | None = Field(
        default=None, pattern="^(numeric|text|date|computed)$"
    )
    unit: str | None = None
    value_numeric: float | None = None
    value_text: str | None = None
    value_date: str | None = None
    format_spec_tr: str | None = None
    format_spec_en: str | None = None
    formula: str | None = None
    depends_on_metric_ids: list[str] | None = None
    metadata_json: dict | None = None
    revision_reason: str | None = None


class MetricResponse(BaseModel):
    id: str
    report_draft_id: str
    metric_code: str
    display_name_tr: str
    display_name_en: str | None = None
    metric_type: str
    unit: str | None = None
    value_numeric: float | None = None
    value_text: str | None = None
    value_date: str | None = None
    format_spec_tr: str | None = None
    format_spec_en: str | None = None
    formula: str | None = None
    depends_on_metric_ids: list[str] | None = None
    metadata_json: dict | None = None
    display_value: str | None = None
    created_at: str
    updated_at: str


class MetricListResponse(BaseModel):
    items: list[MetricResponse]
    total: int


# ── MetricRevision ───────────────────────────────────────────────


class MetricRevisionResponse(BaseModel):
    id: str
    metric_id: str
    changed_by_user_id: str | None = None
    previous_value_numeric: float | None = None
    previous_value_text: str | None = None
    new_value_numeric: float | None = None
    new_value_text: str | None = None
    reason: str | None = None
    created_at: str


class MetricRevisionListResponse(BaseModel):
    items: list[MetricRevisionResponse]
    total: int


# ── Computed Metric ──────────────────────────────────────────────


class ComputeMetricsRequest(BaseModel):
    """Computed metriklerin yeniden hesaplanmasını tetikler."""
    report_draft_id: str = Field(min_length=1)
    metric_codes: list[str] | None = None  # None = tüm computed metrikler


class ComputeMetricsResponse(BaseModel):
    computed_count: int
    errors: list[str] = Field(default_factory=list)


# ── Batch Import ─────────────────────────────────────────────────


class MetricBatchItem(BaseModel):
    metric_code: str = Field(min_length=1, max_length=128)
    display_name_tr: str = Field(min_length=1, max_length=255)
    display_name_en: str | None = None
    metric_type: str = Field(
        default="numeric", pattern="^(numeric|text|date|computed)$"
    )
    unit: str | None = None
    value_numeric: float | None = None
    value_text: str | None = None
    formula: str | None = None


class MetricBatchImportRequest(BaseModel):
    report_draft_id: str = Field(min_length=1)
    items: list[MetricBatchItem] = Field(min_length=1)


class MetricBatchImportResponse(BaseModel):
    created: int
    updated: int
    errors: list[str] = Field(default_factory=list)
