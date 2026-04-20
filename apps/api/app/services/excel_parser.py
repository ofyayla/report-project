# Bu servis, Excel dosyalarından Q&A item'ları parse eder.
# Pivot v3: openpyxl + pandas ile Excel upload → QuestionAnswerItem listesi.

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from io import BytesIO
from typing import Any

import openpyxl
import pandas as pd

logger = logging.getLogger(__name__)


@dataclass
class ParsedQAItem:
    """Parse edilmiş tek bir Q&A kaydı."""

    question: str
    answer: str
    section_mapping: list[str] | None = None
    ordinal: int = 0
    raw_row: int = 0


@dataclass
class ExcelParseResult:
    """Excel parse işleminin sonucu."""

    items: list[ParsedQAItem]
    warnings: list[str] = field(default_factory=list)
    skipped_rows: int = 0
    total_rows: int = 0


# Desteklenen kolon isimlerinin mapping'i — kullanıcılar farklı header kullanabilir
QUESTION_COLUMN_NAMES = {"soru", "question", "q", "sorular"}
ANSWER_COLUMN_NAMES = {"cevap", "answer", "a", "yanıt", "yanit", "cevaplar"}
SECTION_COLUMN_NAMES = {"bölüm", "bolum", "section", "sections", "bölümler", "mapping"}


def _find_column(columns: list[str], candidates: set[str]) -> str | None:
    """Kolon listesinde aday isimlerden ilk eşleşeni döndürür."""
    for col in columns:
        if col.strip().lower() in candidates:
            return col
    return None


def parse_excel_bytes(
    file_bytes: bytes,
    *,
    sheet_name: str | int = 0,
) -> ExcelParseResult:
    """
    Excel dosyasını parse edip Q&A item listesi döndürür.

    Beklenen format:
    | Soru | Cevap | Bölüm (opsiyonel) |
    |------|-------|-------------------|
    | ...  | ...   | ...               |

    Args:
        file_bytes: Excel dosyasının binary içeriği
        sheet_name: Okunacak sheet (isim veya index)

    Returns:
        ExcelParseResult: Parse edilen item'lar ve uyarılar
    """
    warnings: list[str] = []

    try:
        df = pd.read_excel(BytesIO(file_bytes), sheet_name=sheet_name, engine="openpyxl")
    except Exception as e:
        logger.error("Excel parse hatası: %s", e)
        return ExcelParseResult(
            items=[],
            warnings=[f"Excel dosyası okunamadı: {e}"],
            skipped_rows=0,
            total_rows=0,
        )

    if df.empty:
        return ExcelParseResult(
            items=[],
            warnings=["Excel dosyası boş."],
            skipped_rows=0,
            total_rows=0,
        )

    columns = [str(col) for col in df.columns]
    question_col = _find_column(columns, QUESTION_COLUMN_NAMES)
    answer_col = _find_column(columns, ANSWER_COLUMN_NAMES)
    section_col = _find_column(columns, SECTION_COLUMN_NAMES)

    if question_col is None:
        return ExcelParseResult(
            items=[],
            warnings=[
                f"Soru kolonu bulunamadı. Beklenen kolon isimleri: {sorted(QUESTION_COLUMN_NAMES)}. "
                f"Mevcut kolonlar: {columns}"
            ],
            skipped_rows=len(df),
            total_rows=len(df),
        )

    if answer_col is None:
        return ExcelParseResult(
            items=[],
            warnings=[
                f"Cevap kolonu bulunamadı. Beklenen kolon isimleri: {sorted(ANSWER_COLUMN_NAMES)}. "
                f"Mevcut kolonlar: {columns}"
            ],
            skipped_rows=len(df),
            total_rows=len(df),
        )

    items: list[ParsedQAItem] = []
    skipped = 0

    for idx, row in df.iterrows():
        row_num = int(idx) + 2  # Excel satır numarası (header + 0-indexed)

        question = str(row[question_col]).strip() if pd.notna(row[question_col]) else ""
        answer = str(row[answer_col]).strip() if pd.notna(row[answer_col]) else ""

        if not question or not answer:
            skipped += 1
            if not question and not answer:
                continue  # tamamen boş satır, uyarı gerekmez
            warnings.append(
                f"Satır {row_num}: {'Soru' if not question else 'Cevap'} boş — atlandı."
            )
            continue

        section_mapping: list[str] | None = None
        if section_col and pd.notna(row[section_col]):
            raw_section = str(row[section_col]).strip()
            if raw_section:
                # Virgülle ayrılmış bölüm kodlarını parse et
                section_mapping = [s.strip() for s in raw_section.split(",") if s.strip()]

        items.append(
            ParsedQAItem(
                question=question,
                answer=answer,
                section_mapping=section_mapping,
                ordinal=len(items),
                raw_row=row_num,
            )
        )

    logger.info(
        "Excel parse tamamlandı: %d item, %d atlandı, %d uyarı",
        len(items),
        skipped,
        len(warnings),
    )

    return ExcelParseResult(
        items=items,
        warnings=warnings,
        skipped_rows=skipped,
        total_rows=len(df),
    )
