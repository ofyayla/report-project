# Pivot v3: ReportDraft listeleme ve oluşturma endpoint'leri.

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_roles
from app.db.session import get_db
from app.models.core import ReportDraft
from app.schemas.auth import CurrentUser

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/reports", tags=["drafts"])

READ_ROLES = ("admin", "editor", "reviewer", "viewer")
WRITE_ROLES = ("admin", "editor")


# ── Schemas (inline — basit olduğu için ayrı dosya açmadık) ──────


class DraftResponse(BaseModel):
    id: str
    reporting_year: int
    report_type: str
    language: str
    status: str
    created_at: str
    updated_at: str

    model_config = {"from_attributes": True}

    @classmethod
    def from_orm_obj(cls, obj: ReportDraft) -> "DraftResponse":
        return cls(
            id=obj.id,
            reporting_year=obj.reporting_year,
            report_type=obj.report_type,
            language=obj.language,
            status=obj.status,
            created_at=obj.created_at.isoformat(),
            updated_at=obj.updated_at.isoformat(),
        )


class DraftListResponse(BaseModel):
    items: list[DraftResponse]


class CreateDraftRequest(BaseModel):
    reporting_year: int
    report_type: str
    language: str = "tr"
    project_id: str | None = None


# ── Endpoints ────────────────────────────────────────────────────


@router.get("/drafts", response_model=DraftListResponse)
def list_drafts(
    db: Session = Depends(get_db),
    current_user: CurrentUser = Depends(require_roles(*READ_ROLES)),
) -> DraftListResponse:
    drafts = db.scalars(
        select(ReportDraft)
        .where(ReportDraft.tenant_id == current_user.tenant_id)
        .order_by(ReportDraft.reporting_year.desc(), ReportDraft.created_at.desc())
    ).all()

    return DraftListResponse(items=[DraftResponse.from_orm_obj(d) for d in drafts])


@router.post("/drafts", response_model=DraftResponse, status_code=status.HTTP_201_CREATED)
def create_draft(
    body: CreateDraftRequest,
    db: Session = Depends(get_db),
    current_user: CurrentUser = Depends(require_roles(*WRITE_ROLES)),
) -> DraftResponse:
    # Aynı yıl + tip + dil kombinasyonu zaten varsa hata
    existing = db.scalar(
        select(ReportDraft).where(
            ReportDraft.tenant_id == current_user.tenant_id,
            ReportDraft.reporting_year == body.reporting_year,
            ReportDraft.report_type == body.report_type,
            ReportDraft.language == body.language,
        )
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu yıl/tip/dil kombinasyonu için zaten bir taslak var.",
        )

    # project_id yoksa tenant'ın ilk projesini kullan
    project_id = body.project_id
    if not project_id:
        from app.models.core import Project  # noqa: PLC0415
        first_project = db.scalar(
            select(Project).where(Project.tenant_id == current_user.tenant_id).limit(1)
        )
        if first_project is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Tenant'a ait proje bulunamadı.",
            )
        project_id = first_project.id

    draft = ReportDraft(
        tenant_id=current_user.tenant_id,
        project_id=project_id,
        reporting_year=body.reporting_year,
        report_type=body.report_type,
        language=body.language,
        status="draft",
    )
    db.add(draft)
    db.commit()
    db.refresh(draft)

    logger.info("Yeni taslak oluşturuldu: %s (%s/%s)", draft.id, body.reporting_year, body.report_type)
    return DraftResponse.from_orm_obj(draft)
