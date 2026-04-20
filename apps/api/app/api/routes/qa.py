# Bu route, Q&A pipeline uc noktasinin HTTP giris katmanini tanimlar.
# Pivot v3: Excel upload, Q&A set/item CRUD.

from __future__ import annotations

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.dependencies import require_roles
from app.db.session import get_db
from app.models.core import QuestionAnswerItem, QuestionAnswerSet, ReportDraft
from app.schemas.auth import CurrentUser
from app.schemas.qa import (
    ExcelUploadResponse,
    QAItemCreateRequest,
    QAItemListResponse,
    QAItemResponse,
    QAItemUpdateRequest,
    QASetCreateRequest,
    QASetListResponse,
    QASetResponse,
    QASetReviewRequest,
)
from app.services.excel_parser import parse_excel_bytes

router = APIRouter(prefix="/qa", tags=["qa"])

QA_MUTATION_ROLES = ("admin", "editor")
QA_READ_ROLES = ("admin", "editor", "reviewer", "viewer")

EXCEL_MAX_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB
EXCEL_ALLOWED_EXTENSIONS = {".xlsx", ".xls"}


def _to_qa_set_response(qa_set: QuestionAnswerSet) -> QASetResponse:
    return QASetResponse(
        id=qa_set.id,
        report_draft_id=qa_set.report_draft_id,
        source=qa_set.source,
        original_filename=qa_set.original_filename,
        review_status=qa_set.review_status,
        item_count=qa_set.item_count,
        created_at=qa_set.created_at.isoformat(),
    )


def _to_qa_item_response(item: QuestionAnswerItem) -> QAItemResponse:
    return QAItemResponse(
        id=item.id,
        qa_set_id=item.qa_set_id,
        question=item.question,
        answer=item.answer,
        section_mapping=item.section_mapping,
        ordinal=item.ordinal,
        created_at=item.created_at.isoformat(),
    )


def _require_draft(db: Session, draft_id: str) -> ReportDraft:
    draft = db.get(ReportDraft, draft_id)
    if draft is None:
        raise HTTPException(status_code=404, detail="Report draft not found.")
    return draft


# ── Q&A Set endpoints ───────────────────────────────────────────


@router.get("/sets", response_model=QASetListResponse, status_code=status.HTTP_200_OK)
async def list_qa_sets(
    report_draft_id: str = Query(min_length=1),
    user: CurrentUser = Depends(require_roles(*QA_READ_ROLES)),
    db: Session = Depends(get_db),
) -> QASetListResponse:
    """Bir report draft'a ait tüm Q&A set'leri listeler."""
    _ = user
    _require_draft(db, report_draft_id)
    query = (
        select(QuestionAnswerSet)
        .where(QuestionAnswerSet.report_draft_id == report_draft_id)
        .order_by(QuestionAnswerSet.created_at.desc())
    )
    sets = db.scalars(query).all()
    return QASetListResponse(
        items=[_to_qa_set_response(s) for s in sets],
        total=len(sets),
    )


@router.post("/sets", response_model=QASetResponse, status_code=status.HTTP_201_CREATED)
async def create_qa_set(
    payload: QASetCreateRequest,
    user: CurrentUser = Depends(require_roles(*QA_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> QASetResponse:
    """Manuel Q&A seti oluşturur."""
    _ = user
    _require_draft(db, payload.report_draft_id)

    qa_set = QuestionAnswerSet(
        report_draft_id=payload.report_draft_id,
        source=payload.source,
        review_status="pending",
        item_count=0,
    )
    db.add(qa_set)
    db.commit()
    db.refresh(qa_set)
    return _to_qa_set_response(qa_set)


@router.patch("/sets/{set_id}/review", response_model=QASetResponse, status_code=status.HTTP_200_OK)
async def update_qa_set_review(
    set_id: str,
    payload: QASetReviewRequest,
    user: CurrentUser = Depends(require_roles(*QA_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> QASetResponse:
    """Q&A set'in review durumunu günceller."""
    _ = user
    qa_set = db.get(QuestionAnswerSet, set_id)
    if qa_set is None:
        raise HTTPException(status_code=404, detail="Q&A set not found.")

    qa_set.review_status = payload.review_status
    db.commit()
    db.refresh(qa_set)
    return _to_qa_set_response(qa_set)


@router.delete("/sets/{set_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_qa_set(
    set_id: str,
    user: CurrentUser = Depends(require_roles(*QA_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> None:
    """Q&A set ve altındaki tüm item'ları siler."""
    _ = user
    qa_set = db.get(QuestionAnswerSet, set_id)
    if qa_set is None:
        raise HTTPException(status_code=404, detail="Q&A set not found.")

    db.delete(qa_set)
    db.commit()


# ── Excel Upload ─────────────────────────────────────────────────


@router.post(
    "/sets/{set_id}/upload-excel",
    response_model=ExcelUploadResponse,
    status_code=status.HTTP_201_CREATED,
)
async def upload_excel_qa(
    set_id: str,
    file: UploadFile = File(...),
    user: CurrentUser = Depends(require_roles(*QA_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> ExcelUploadResponse:
    """
    Excel dosyasından Q&A item'larını parse edip mevcut set'e ekler.

    Beklenen Excel formatı:
    | Soru   | Cevap   | Bölüm (opsiyonel) |
    |--------|---------|-------------------|
    | ...    | ...     | SECTION_CODE,...   |
    """
    _ = user
    qa_set = db.get(QuestionAnswerSet, set_id)
    if qa_set is None:
        raise HTTPException(status_code=404, detail="Q&A set not found.")

    # Dosya validasyonu
    filename = file.filename or "upload.xlsx"
    suffix = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if suffix not in EXCEL_ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Dosya formatı desteklenmiyor. Kabul edilen: {sorted(EXCEL_ALLOWED_EXTENSIONS)}",
        )

    payload = await file.read()
    if not payload:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Dosya boş.")
    if len(payload) > EXCEL_MAX_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Dosya 10 MB'den büyük olamaz.",
        )

    # Parse
    result = parse_excel_bytes(payload)

    if not result.items and result.warnings:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="; ".join(result.warnings),
        )

    # Item'ları kaydet
    current_max_ordinal = (
        db.scalar(
            select(func.max(QuestionAnswerItem.ordinal)).where(
                QuestionAnswerItem.qa_set_id == set_id
            )
        )
        or -1
    )

    items_created = 0
    for parsed_item in result.items:
        current_max_ordinal += 1
        item = QuestionAnswerItem(
            qa_set_id=set_id,
            question=parsed_item.question,
            answer=parsed_item.answer,
            section_mapping=parsed_item.section_mapping,
            ordinal=current_max_ordinal,
        )
        db.add(item)
        items_created += 1

    # Set metadata güncelle
    qa_set.source = "excel"
    qa_set.original_filename = filename
    qa_set.item_count = (
        db.scalar(
            select(func.count(QuestionAnswerItem.id)).where(
                QuestionAnswerItem.qa_set_id == set_id
            )
        )
        or 0
    ) + items_created

    db.commit()
    db.refresh(qa_set)

    return ExcelUploadResponse(
        qa_set_id=qa_set.id,
        items_parsed=items_created,
        items_skipped=result.skipped_rows,
        warnings=result.warnings,
    )


# ── Q&A Item endpoints ──────────────────────────────────────────


@router.get(
    "/sets/{set_id}/items",
    response_model=QAItemListResponse,
    status_code=status.HTTP_200_OK,
)
async def list_qa_items(
    set_id: str,
    user: CurrentUser = Depends(require_roles(*QA_READ_ROLES)),
    db: Session = Depends(get_db),
) -> QAItemListResponse:
    """Bir Q&A set'e ait tüm item'ları listeler."""
    _ = user
    qa_set = db.get(QuestionAnswerSet, set_id)
    if qa_set is None:
        raise HTTPException(status_code=404, detail="Q&A set not found.")

    query = (
        select(QuestionAnswerItem)
        .where(QuestionAnswerItem.qa_set_id == set_id)
        .order_by(QuestionAnswerItem.ordinal.asc())
    )
    items = db.scalars(query).all()
    return QAItemListResponse(
        items=[_to_qa_item_response(i) for i in items],
        total=len(items),
    )


@router.post(
    "/sets/{set_id}/items",
    response_model=QAItemResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_qa_item(
    set_id: str,
    payload: QAItemCreateRequest,
    user: CurrentUser = Depends(require_roles(*QA_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> QAItemResponse:
    """Manuel Q&A item oluşturur."""
    _ = user
    qa_set = db.get(QuestionAnswerSet, set_id)
    if qa_set is None:
        raise HTTPException(status_code=404, detail="Q&A set not found.")

    item = QuestionAnswerItem(
        qa_set_id=set_id,
        question=payload.question.strip(),
        answer=payload.answer.strip(),
        section_mapping=payload.section_mapping,
        ordinal=payload.ordinal,
    )
    db.add(item)

    qa_set.item_count = (
        db.scalar(
            select(func.count(QuestionAnswerItem.id)).where(
                QuestionAnswerItem.qa_set_id == set_id
            )
        )
        or 0
    ) + 1

    db.commit()
    db.refresh(item)
    return _to_qa_item_response(item)


@router.patch(
    "/items/{item_id}",
    response_model=QAItemResponse,
    status_code=status.HTTP_200_OK,
)
async def update_qa_item(
    item_id: str,
    payload: QAItemUpdateRequest,
    user: CurrentUser = Depends(require_roles(*QA_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> QAItemResponse:
    """Q&A item günceller."""
    _ = user
    item = db.get(QuestionAnswerItem, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Q&A item not found.")

    if payload.question is not None:
        item.question = payload.question.strip()
    if payload.answer is not None:
        item.answer = payload.answer.strip()
    if payload.section_mapping is not None:
        item.section_mapping = payload.section_mapping
    if payload.ordinal is not None:
        item.ordinal = payload.ordinal

    db.commit()
    db.refresh(item)
    return _to_qa_item_response(item)


@router.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_qa_item(
    item_id: str,
    user: CurrentUser = Depends(require_roles(*QA_MUTATION_ROLES)),
    db: Session = Depends(get_db),
) -> None:
    """Q&A item siler ve set'in item_count'unu günceller."""
    _ = user
    item = db.get(QuestionAnswerItem, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Q&A item not found.")

    set_id = item.qa_set_id
    db.delete(item)

    qa_set = db.get(QuestionAnswerSet, set_id)
    if qa_set:
        qa_set.item_count = max(0, qa_set.item_count - 1)

    db.commit()
