# Pivot v3: ReportSection, ReportSectionVersion ve SectionComment şema tanımları.

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


# ── ReportSection ────────────────────────────────────────────────


class ReportSectionResponse(BaseModel):
    id: str
    report_draft_id: str | None
    section_code: str
    title: str
    status: str
    ordinal: int
    current_version_id: str | None
    current_content_json: dict | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class SectionListResponse(BaseModel):
    items: list[ReportSectionResponse]


# ── ReportSectionVersion ─────────────────────────────────────────

GenerationMode = Literal["manual", "llm_batch", "llm_edit", "translation"]


class SectionVersionResponse(BaseModel):
    id: str
    report_section_id: str
    parent_version_id: str | None
    content_json: dict | None
    generation_mode: GenerationMode
    prompt_used: str | None
    is_current: bool
    created_by_user_id: str | None
    created_at: datetime

    model_config = {"from_attributes": True}


class SectionVersionListResponse(BaseModel):
    items: list[SectionVersionResponse]


class SaveVersionRequest(BaseModel):
    content_json: dict = Field(..., description="Tiptap ProseMirror JSON")
    generation_mode: GenerationMode = "manual"
    prompt_used: str | None = None


# ── SectionComment ───────────────────────────────────────────────


class AnchorJson(BaseModel):
    from_: int = Field(alias="from")
    to: int

    model_config = {"populate_by_name": True}


class SectionCommentResponse(BaseModel):
    id: str
    report_section_id: str
    parent_comment_id: str | None
    author_user_id: str
    author_name: str | None = None
    content: str
    anchor_json: dict | None
    resolved: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class SectionCommentListResponse(BaseModel):
    items: list[SectionCommentResponse]


class AddCommentRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=4000)
    parent_comment_id: str | None = None
    anchor_json: dict | None = None
