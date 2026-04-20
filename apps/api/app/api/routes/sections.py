# Pivot v3: Rapor bölümleri — section CRUD, version chain, yorum yönetimi.

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.auth.dependencies import require_roles
from app.db.session import get_db
from app.models.core import (
    ReportDraft,
    ReportSection,
    ReportSectionVersion,
    SectionComment,
)
from app.schemas.auth import CurrentUser
from app.schemas.sections import (
    AddCommentRequest,
    ReportSectionResponse,
    SaveVersionRequest,
    SectionCommentListResponse,
    SectionCommentResponse,
    SectionListResponse,
    SectionVersionListResponse,
    SectionVersionResponse,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/reports/{draft_id}/sections", tags=["sections"])

READ_ROLES = ("admin", "editor", "reviewer", "viewer")
WRITE_ROLES = ("admin", "editor")


# ── Helpers ───────────────────────────────────────────────────────


def _get_draft_or_404(draft_id: str, db: Session, tenant_id: str) -> ReportDraft:
    draft = db.scalar(
        select(ReportDraft).where(
            ReportDraft.id == draft_id,
            ReportDraft.tenant_id == tenant_id,
        )
    )
    if draft is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Draft bulunamadı.")
    return draft


def _get_section_or_404(section_id: str, draft_id: str, db: Session) -> ReportSection:
    section = db.scalar(
        select(ReportSection).where(
            ReportSection.id == section_id,
            ReportSection.report_draft_id == draft_id,
        )
    )
    if section is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bölüm bulunamadı.")
    return section


def _section_to_response(section: ReportSection, db: Session) -> ReportSectionResponse:
    current_content: dict | None = None
    if section.current_version_id:
        ver = db.get(ReportSectionVersion, section.current_version_id)
        current_content = ver.content_json if ver else None

    return ReportSectionResponse(
        id=section.id,
        report_draft_id=section.report_draft_id,
        section_code=section.section_code,
        title=section.title,
        status=section.status,
        ordinal=section.ordinal,
        current_version_id=section.current_version_id,
        current_content_json=current_content,
        created_at=section.created_at,
        updated_at=section.updated_at,
    )


# ── Section list ──────────────────────────────────────────────────


@router.get("", response_model=SectionListResponse)
def list_sections(
    draft_id: str,
    db: Session = Depends(get_db),
    current_user: CurrentUser = Depends(require_roles(*READ_ROLES)),
) -> SectionListResponse:
    _get_draft_or_404(draft_id, db, current_user.tenant_id)

    sections = db.scalars(
        select(ReportSection)
        .where(ReportSection.report_draft_id == draft_id)
        .order_by(ReportSection.ordinal)
    ).all()

    return SectionListResponse(
        items=[_section_to_response(s, db) for s in sections]
    )


@router.get("/{section_id}", response_model=ReportSectionResponse)
def get_section(
    draft_id: str,
    section_id: str,
    db: Session = Depends(get_db),
    current_user: CurrentUser = Depends(require_roles(*READ_ROLES)),
) -> ReportSectionResponse:
    _get_draft_or_404(draft_id, db, current_user.tenant_id)
    section = _get_section_or_404(section_id, draft_id, db)
    return _section_to_response(section, db)


# ── Version chain ─────────────────────────────────────────────────


@router.get("/{section_id}/versions", response_model=SectionVersionListResponse)
def list_versions(
    draft_id: str,
    section_id: str,
    db: Session = Depends(get_db),
    current_user: CurrentUser = Depends(require_roles(*READ_ROLES)),
) -> SectionVersionListResponse:
    _get_draft_or_404(draft_id, db, current_user.tenant_id)
    _get_section_or_404(section_id, draft_id, db)

    versions = db.scalars(
        select(ReportSectionVersion)
        .where(ReportSectionVersion.report_section_id == section_id)
        .order_by(ReportSectionVersion.created_at.desc())
    ).all()

    return SectionVersionListResponse(
        items=[SectionVersionResponse.model_validate(v) for v in versions]
    )


@router.post(
    "/{section_id}/versions",
    response_model=SectionVersionResponse,
    status_code=status.HTTP_201_CREATED,
)
def save_version(
    draft_id: str,
    section_id: str,
    body: SaveVersionRequest,
    db: Session = Depends(get_db),
    current_user: CurrentUser = Depends(require_roles(*WRITE_ROLES)),
) -> SectionVersionResponse:
    _get_draft_or_404(draft_id, db, current_user.tenant_id)
    section = _get_section_or_404(section_id, draft_id, db)

    # Önceki current versiyonu devre dışı bırak
    if section.current_version_id:
        db.execute(
            update(ReportSectionVersion)
            .where(ReportSectionVersion.id == section.current_version_id)
            .values(is_current=False)
        )

    new_version = ReportSectionVersion(
        report_section_id=section_id,
        parent_version_id=section.current_version_id,
        content_json=body.content_json,
        generation_mode=body.generation_mode,
        prompt_used=body.prompt_used,
        is_current=True,
        created_by_user_id=current_user.user_id,
    )
    db.add(new_version)
    db.flush()

    # Section'ın current pointer'ını güncelle
    section.current_version_id = new_version.id
    db.commit()
    db.refresh(new_version)

    logger.info("Yeni versiyon kaydedildi: section=%s version=%s", section_id, new_version.id)
    return SectionVersionResponse.model_validate(new_version)


@router.post("/{section_id}/versions/{version_id}/revert", response_model=SectionVersionResponse)
def revert_to_version(
    draft_id: str,
    section_id: str,
    version_id: str,
    db: Session = Depends(get_db),
    current_user: CurrentUser = Depends(require_roles(*WRITE_ROLES)),
) -> SectionVersionResponse:
    _get_draft_or_404(draft_id, db, current_user.tenant_id)
    section = _get_section_or_404(section_id, draft_id, db)

    target = db.scalar(
        select(ReportSectionVersion).where(
            ReportSectionVersion.id == version_id,
            ReportSectionVersion.report_section_id == section_id,
        )
    )
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Versiyon bulunamadı.")

    # Revert = hedef içeriği ile yeni versiyon oluştur (immutable zincir korunur)
    if section.current_version_id:
        db.execute(
            update(ReportSectionVersion)
            .where(ReportSectionVersion.id == section.current_version_id)
            .values(is_current=False)
        )

    reverted = ReportSectionVersion(
        report_section_id=section_id,
        parent_version_id=section.current_version_id,
        content_json=target.content_json,
        generation_mode="manual",
        prompt_used=f"revert:{version_id}",
        is_current=True,
        created_by_user_id=current_user.user_id,
    )
    db.add(reverted)
    db.flush()

    section.current_version_id = reverted.id
    db.commit()
    db.refresh(reverted)

    logger.info("Versiyon geri alındı: section=%s → %s (yeni: %s)", section_id, version_id, reverted.id)
    return SectionVersionResponse.model_validate(reverted)


# ── Comments ──────────────────────────────────────────────────────


@router.get("/{section_id}/comments", response_model=SectionCommentListResponse)
def list_comments(
    draft_id: str,
    section_id: str,
    db: Session = Depends(get_db),
    current_user: CurrentUser = Depends(require_roles(*READ_ROLES)),
) -> SectionCommentListResponse:
    _get_draft_or_404(draft_id, db, current_user.tenant_id)
    _get_section_or_404(section_id, draft_id, db)

    comments = db.scalars(
        select(SectionComment)
        .where(SectionComment.report_section_id == section_id)
        .order_by(SectionComment.created_at)
    ).all()

    return SectionCommentListResponse(
        items=[SectionCommentResponse.model_validate(c) for c in comments]
    )


@router.post(
    "/{section_id}/comments",
    response_model=SectionCommentResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_comment(
    draft_id: str,
    section_id: str,
    body: AddCommentRequest,
    db: Session = Depends(get_db),
    current_user: CurrentUser = Depends(require_roles(*READ_ROLES)),
) -> SectionCommentResponse:
    _get_draft_or_404(draft_id, db, current_user.tenant_id)
    _get_section_or_404(section_id, draft_id, db)

    if body.parent_comment_id:
        parent = db.get(SectionComment, body.parent_comment_id)
        if parent is None or parent.report_section_id != section_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Geçersiz parent yorum.")

    comment = SectionComment(
        report_section_id=section_id,
        parent_comment_id=body.parent_comment_id,
        author_user_id=current_user.user_id,
        content=body.content,
        anchor_json=body.anchor_json,
        resolved=False,
    )
    db.add(comment)
    db.commit()
    db.refresh(comment)
    return SectionCommentResponse.model_validate(comment)


@router.post("/{section_id}/comments/{comment_id}/resolve", response_model=SectionCommentResponse)
def resolve_comment(
    draft_id: str,
    section_id: str,
    comment_id: str,
    db: Session = Depends(get_db),
    current_user: CurrentUser = Depends(require_roles(*WRITE_ROLES)),
) -> SectionCommentResponse:
    _get_draft_or_404(draft_id, db, current_user.tenant_id)
    _get_section_or_404(section_id, draft_id, db)

    comment = db.scalar(
        select(SectionComment).where(
            SectionComment.id == comment_id,
            SectionComment.report_section_id == section_id,
        )
    )
    if comment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Yorum bulunamadı.")

    comment.resolved = True
    db.commit()
    db.refresh(comment)
    return SectionCommentResponse.model_validate(comment)
