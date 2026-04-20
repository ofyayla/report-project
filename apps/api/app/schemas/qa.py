# Bu sema dosyasi, Q&A pipeline icin API veri sozlesmelerini tanimlar.

from __future__ import annotations

from pydantic import BaseModel, Field


# ── Q&A Set ──────────────────────────────────────────────────────


class QASetCreateRequest(BaseModel):
    report_draft_id: str = Field(min_length=1)
    source: str = Field(default="manual", pattern="^(manual|excel)$")


class QASetResponse(BaseModel):
    id: str
    report_draft_id: str
    source: str
    original_filename: str | None = None
    review_status: str
    item_count: int
    created_at: str


class QASetListResponse(BaseModel):
    items: list[QASetResponse]
    total: int


class QASetReviewRequest(BaseModel):
    review_status: str = Field(pattern="^(pending|reviewed|approved)$")


# ── Q&A Item ─────────────────────────────────────────────────────


class QAItemCreateRequest(BaseModel):
    question: str = Field(min_length=1)
    answer: str = Field(min_length=1)
    section_mapping: list[str] | None = None
    ordinal: int = Field(default=0, ge=0)


class QAItemUpdateRequest(BaseModel):
    question: str | None = None
    answer: str | None = None
    section_mapping: list[str] | None = None
    ordinal: int | None = None


class QAItemResponse(BaseModel):
    id: str
    qa_set_id: str
    question: str
    answer: str
    section_mapping: list[str] | None = None
    ordinal: int
    created_at: str


class QAItemListResponse(BaseModel):
    items: list[QAItemResponse]
    total: int


# ── Excel Upload ─────────────────────────────────────────────────


class ExcelUploadResponse(BaseModel):
    qa_set_id: str
    items_parsed: int
    items_skipped: int
    warnings: list[str] = Field(default_factory=list)


# ── Glossary ─────────────────────────────────────────────────────


class GlossaryEntryCreateRequest(BaseModel):
    term_tr: str = Field(min_length=1, max_length=255)
    term_en: str = Field(min_length=1, max_length=255)
    context: str | None = None
    is_mandatory: bool = True


class GlossaryEntryUpdateRequest(BaseModel):
    term_tr: str | None = None
    term_en: str | None = None
    context: str | None = None
    is_mandatory: bool | None = None


class GlossaryEntryResponse(BaseModel):
    id: str
    tenant_id: str
    term_tr: str
    term_en: str
    context: str | None = None
    is_mandatory: bool
    created_at: str


class GlossaryListResponse(BaseModel):
    items: list[GlossaryEntryResponse]
    total: int
