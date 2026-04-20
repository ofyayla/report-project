# Bu route, glossary uc noktasinin HTTP giris katmanini tanimlar.
# Pivot v3: TranslationGlossary CRUD — TR↔EN kurumsal terminoloji.

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_roles
from app.db.session import get_db
from app.models.core import Tenant, TranslationGlossary
from app.schemas.auth import CurrentUser
from app.schemas.qa import (
    GlossaryEntryCreateRequest,
    GlossaryEntryResponse,
    GlossaryEntryUpdateRequest,
    GlossaryListResponse,
)

router = APIRouter(prefix="/glossary", tags=["glossary"])

GLOSSARY_MUTATION_ROLES = ("admin", "editor")
GLOSSARY_READ_ROLES = ("admin", "editor", "reviewer", "viewer")


def _to_glossary_response(entry: TranslationGlossary) -> GlossaryEntryResponse:
    return GlossaryEntryResponse(
        id=entry.id,
        tenant_id=entry.tenant_id,
        term_tr=entry.term_tr,
        term_en=entry.term_en,
        context=entry.context,
        is_mandatory=entry.is_mandatory,
        created_at=entry.created_at.isoformat(),
    )


@router.get("/", response_model=GlossaryListResponse, status_code=status.HTTP_200_OK)
async def list_glossary(
    tenant_id: str = Query(min_length=1),
    search: str | None = Query(default=None, max_length=128),
    user: CurrentUser = Depends(require_roles(*GLOSSARY_READ_ROLES)),
    db: Session = Depends(get_db),
) -> GlossaryListResponse:
    """Tenant'a ait sözlük girdilerini listeler. search ile TR veya EN terim arar."""
    _ = user
    tenant = db.get(Tenant, tenant_id)
    if tenant is None:
        raise HTTPException(status_code=404, detail="Tenant not found.")

    query = (
        select(TranslationGlossary)
        .where(TranslationGlossary.tenant_id == tenant_id)
        .order_by(TranslationGlossary.term_tr.asc())
    )

    if search and search.strip():
        term = f"%{search.strip().lower()}%"
        query = query.where(
            TranslationGlossary.term_tr.ilike(term)
            | TranslationGlossary.term_en.ilike(term)
        )

    entries = db.scalars(query).all()
    return GlossaryListResponse(
        items=[_to_glossary_response(e) for e in entries],
        total=len(entries),
    )


@router.post("/", response_model=GlossaryEntryResponse, status_code=status.HTTP_201_CREATED)
async def create_glossary_entry(
    tenant_id: str = Query(min_length=1),
    payload: GlossaryEntryCreateRequest = ...,
    user: CurrentUser = Depends(require_roles(*GLOSSARY_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> GlossaryEntryResponse:
    """Yeni sözlük girdisi oluşturur."""
    _ = user
    tenant = db.get(Tenant, tenant_id)
    if tenant is None:
        raise HTTPException(status_code=404, detail="Tenant not found.")

    # Aynı TR terim kontrolü
    existing = db.scalar(
        select(TranslationGlossary).where(
            TranslationGlossary.tenant_id == tenant_id,
            TranslationGlossary.term_tr == payload.term_tr.strip(),
        )
    )
    if existing is not None:
        raise HTTPException(status_code=409, detail="Bu Türkçe terim zaten sözlükte mevcut.")

    entry = TranslationGlossary(
        tenant_id=tenant_id,
        term_tr=payload.term_tr.strip(),
        term_en=payload.term_en.strip(),
        context=payload.context.strip() if payload.context else None,
        is_mandatory=payload.is_mandatory,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return _to_glossary_response(entry)


@router.patch("/{entry_id}", response_model=GlossaryEntryResponse, status_code=status.HTTP_200_OK)
async def update_glossary_entry(
    entry_id: str,
    payload: GlossaryEntryUpdateRequest,
    user: CurrentUser = Depends(require_roles(*GLOSSARY_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> GlossaryEntryResponse:
    """Sözlük girdisini günceller."""
    _ = user
    entry = db.get(TranslationGlossary, entry_id)
    if entry is None:
        raise HTTPException(status_code=404, detail="Glossary entry not found.")

    if payload.term_tr is not None:
        entry.term_tr = payload.term_tr.strip()
    if payload.term_en is not None:
        entry.term_en = payload.term_en.strip()
    if payload.context is not None:
        entry.context = payload.context.strip() if payload.context else None
    if payload.is_mandatory is not None:
        entry.is_mandatory = payload.is_mandatory

    db.commit()
    db.refresh(entry)
    return _to_glossary_response(entry)


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_glossary_entry(
    entry_id: str,
    user: CurrentUser = Depends(require_roles(*GLOSSARY_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> None:
    """Sözlük girdisini siler."""
    _ = user
    entry = db.get(TranslationGlossary, entry_id)
    if entry is None:
        raise HTTPException(status_code=404, detail="Glossary entry not found.")

    db.delete(entry)
    db.commit()
