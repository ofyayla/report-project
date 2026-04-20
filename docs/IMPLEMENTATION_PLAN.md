# Veni AI Report Factory — Pivot v3 İmplementasyon Planı (v2 — Review Sonrası)

CLAUDE.md'de tanımlanan yeni mimari pivotunun mevcut kod tabanı üzerindeki etki analizi ve adım adım uygulama planı.

> [!NOTE]
> Bu plan, kullanıcı review'ları doğrultusunda güncellenmiştir. Temel prensipler:
> - **Kademeli geçiş** — mevcut kod silmeden, yeni özellikler eklenerek ilerlenecek
> - **Multi-agentic yapı değerlendirilecek** — LangGraph korunacak, yeni mimariye adapte edilebilir
> - **Mevcut frontend sayfaları korunacak** — yeni sayfalar eklenecek, gereksizler sonra silinecek
> - **Birlikte karar** — worker ve servisler için silme/yazma kararları birlikte verilecek

---

## Durum Özeti: Mevcut Kod Tabanı vs Yeni Mimari

### Mevcut Durum

| Katman | Mevcut | Boyut | Durum |
|---|---|---|---|
| **Backend API** | FastAPI + SQLAlchemy 2.0 + Alembic | `apps/api/` | ✅ İskelet korunacak |
| **Frontend** | Next.js 16 + React 19 + Tailwind 4 | `apps/web/` | ✅ Korunacak, üzerine eklenecek |
| **Connector Agent** | SAP/Logo/Netsis agent | `apps/connector-agent/` | ❌ Silinecek (onaylandı) |
| **Worker** | ARQ worker | `services/worker/` | 🤝 **Birlikte karar verilecek** |
| **DB Models** | 828 satır, 25+ model | `apps/api/app/models/core.py` | ⚠️ Kademeli dönüşüm |
| **Services** | report_factory, integrations, retrieval, verifier, PDF | `apps/api/app/services/` | 🔍 **Özellik bazlı değerlendirme** |
| **Orchestration** | LangGraph workflow | `apps/api/app/orchestration/` | 🔄 **Korunacak, yeni yapıya adapte edilecek** |
| **Bağımlılıklar** | azure-*, weasyprint, reportlab, pypdf | `pyproject.toml` | ⚠️ Kademeli kaldırma |

### Hedef Durum (Pivot v3)

| Katman | Hedef | Yeni/Değişiklik |
|---|---|---|
| **LLM Runtime** | vLLM `localhost:8821` (Qwen3.6-35B) | **Yeni** — OpenAI SDK client |
| **Editor** | Tiptap + ProseMirror + Y.js | **Yeni** — Rich text editing |
| **Realtime Collab** | Hocuspocus + Redis + Y.js | **Yeni** — `apps/collab-server/` |
| **Embeddings** | Jina Embedding v4 (multimodal) | **Yeni** — pgvector'a kayıt |
| **Vector Search** | pgvector (ayakta) | **Yeni** — Semantic search |
| **Storage** | MinIO veya filesystem | **Değişti** — Azure Blob yerine |
| **Q&A Pipeline** | UI form üzerinden soru-cevap | **Yeni** |
| **Export** | DOCX + Markdown (PDF yok) | **Değişti** |
| **Orchestration** | LangGraph (mevcut) + multi-agentic potansiyel | 🔄 Korunup adapte edilecek |

---

## AGENTS.md vs CLAUDE.md — Strateji

> [!NOTE]
> **Karar:** AGENTS.md mevcut yapının özeti olarak korunacak, ancak yeni mimariye göre **yeniden yazılacak**. Bu süreçte soru-cevap ile birlikte ilerlenecek.
>
> **Multi-agentic yapı:** Yeni mimaride de multi-agentic bir yapı kurulabilir. LangGraph orchestration katmanı korunacak ve lokal vLLM + Qwen3.6 modeline adapte edilecek.
>
> Güncellenecek alanlar:
> - Model allowlist: `gpt-5.2` → `Qwen/Qwen3.6-35B-A3B-FP8` (lokal vLLM)
> - Embedding: `text-embedding-3-large` → `jina-embedding-v4` (lokal Jina)
> - Endpoint policy: Azure AI Foundry → `localhost:8821` (vLLM) + lokal servisler
> - Agent registry: Mevcut agent tanımları yeni ihtiyaçlara göre sadeleştirilecek

---

## Resolved Decisions (Review Sonrası)

| Soru | Karar |
|---|---|
| Legacy kod silme zamanlaması | **Kademeli** — mevcut yapıyı silmeden ilerlenecek |
| compose.yaml | Standalone çalışma desteği + dokümantasyon gerekli |
| Alembic stratejisi | **Sıfırdan başlanabilir** — mevcutta veri yok |
| Frontend sayfaları | **Hiçbiri silinmeyecek** — mevcut yapıya ekleyerek ilerlenecek |
| `apps/connector-agent/` | **Silinecek** (onaylandı) |
| `apps/api/app/orchestration/` | **Korunacak** — yeni yapıya adapte edilecek |
| Services silme | **Hemen silinmeyecek** — özellik bazlı değerlendirilecek |
| Worker | **Birlikte karar verilecek** — nelerin yazılıp silineceği ortak belirlenecek |

---

## Proposed Changes — Milestone Bazlı

### M1: Infra + Yeni Altyapı Kurulumu (1 hafta) ✅ TAMAMLANDI

> [!IMPORTANT]
> M1'de **sadece** connector-agent silinecek. Diğer tüm mevcut kod korunarak yeni servisler **yanına** eklenecek.

#### Silme

##### [DELETE] `apps/connector-agent/` (tüm klasör)
SAP/Logo/Netsis connector agent — onaylandı.

#### Yeni Servisler

##### [NEW] `apps/api/app/services/llm_client.py`
vLLM OpenAI-compatible async client wrapper:
- `AsyncOpenAI(base_url="http://localhost:8821/v1")`
- Section generation, hallucination check, translation fonksiyonları
- Her çağrı `LLMInteraction` tablosuna log

##### [NEW] `apps/api/app/services/embedding_client.py`
Jina Embedding v4 client:
- Text embedding (single + batch)
- Image embedding
- pgvector'a kayıt

##### [NEW] `apps/api/app/services/vector_search.py`
pgvector-based semantic search:
- Hybrid retrieval (semantic + keyword)
- Tenant/project isolation

##### [NEW] `apps/collab-server/` (Node.js)
Hocuspocus server:
- `package.json`, `Dockerfile`, `src/index.ts`
- Redis adapter, PostgreSQL persistence
- JWT authentication

#### Altyapı Güncellemeleri

##### [MODIFY] `compose.yaml`
- postgres image → `pgvector/pgvector:pg16`
- Yeni servis: `collab-server` (Hocuspocus, port 1234)
- Yeni servis: `minio` (port 9000/9001)
- Mevcut servisler korunacak
- Yeni env vars eklenecek (VLLM, PGVECTOR, JINA)
- **Standalone çalışma dokümantasyonu** oluşturulacak

##### [MODIFY] `.env.example`
Mevcut Azure değişkenleri şimdilik korunacak (kademeli geçiş). Yeni servis değişkenleri eklenecek:
- `VLLM_BASE_URL`, `PGVECTOR_*`, `JINA_EMBEDDING_BASE`, `MINIO_*`, `HOCUSPOCUS_*`

##### [MODIFY] `apps/api/pyproject.toml`
Mevcut bağımlılıklar korunacak, yeni bağımlılıklar eklenecek:
```diff
+  "openai>=1.50.0,<2.0.0",        # vLLM OpenAI-compatible client
+  "openpyxl>=3.1.0,<4.0.0",       # Excel parsing
+  "pandas>=2.2.0,<3.0.0",         # Data manipulation
+  "python-docx>=1.1.0,<2.0.0",    # DOCX export
+  "pgvector>=0.3.0,<1.0.0",       # pgvector SQLAlchemy extension
+  "httpx>=0.27.0,<1.0.0",         # Jina embedding client
+  "minio>=7.2.0,<8.0.0",          # MinIO client
```

---

### M2: Yeni Model + Auth (1.5 hafta) ✅ TAMAMLANDI

##### [DELETE] Mevcut Alembic migration'lar
`apps/api/alembic/versions/` altındaki 6 migration silinecek (veri yok, onaylandı).

##### [MODIFY] `apps/api/app/models/core.py`
Mevcut modeller **korunacak**. Yeni modeller **eklenerek** ilerlenecek:

```python
# Yeni modeller (CLAUDE.md Bölüm 6)
class ReportTemplate        # rapor tipi + dil bazlı bölüm şablonları, prompt'lar
class TranslationGlossary   # TR↔EN kurumsal terminoloji
class ReportDraft            # reporting_year, report_type, language, status
class QuestionAnswerSet      # Q&A seti
class QuestionAnswerItem     # Tek Q&A item
class ReportMetric           # Global metrik — single source of truth
class MetricRevision         # İmmutable revizyon zinciri
class ReportSectionVersion   # İmmutable version chain (content_json Tiptap)
class SectionComment         # Threaded, anchor_json ile pozisyona bağlı
class HallucinationWarning   # Post-gen LLM check sonuçları
class LLMInteraction         # Her LLM çağrısı audit izi
class ReviewDecision         # Tek aşamalı review
class PublishedReportSnapshot # İmzasız frozen snapshot
```

##### [NEW] Yeni initial migration
`alembic revision --autogenerate -m "pivot_v3_initial"` ile sıfırdan.

##### [MODIFY] RBAC genişletme
`Membership.role` alanı için yeni roller: `admin`, `editor`, `reviewer`, `viewer`

---

### M3: Q&A Pipeline (1.5 hafta) ✅ TAMAMLANDI

##### [NEW] `apps/api/app/services/excel_parser.py`
- openpyxl + pandas ile Excel upload parsing
- Q&A item extraction, validation rules

##### [NEW] `apps/api/app/api/routes/qa.py`
- Q&A set CRUD, Excel upload endpoint, Q&A item validation

##### [NEW] Frontend: Q&A form sayfası (mevcut yapıya eklenir)
- Yeni route: `apps/web/src/app/qa/`
- Excel upload zone + Manuel Q&A form
- Section mapping UI + review status

##### [NEW] `apps/api/app/api/routes/glossary.py`
- TranslationGlossary CRUD + Glossary admin

---

### M4: Metric System (2 hafta) ✅ TAMAMLANDI

##### [NEW] `apps/api/app/api/routes/metrics.py`
- ReportMetric CRUD, computed metrics, revision history

##### [NEW] Frontend: Metric sidebar (mevcut yapıya eklenir)
- Metric CRUD UI, formula editor, WebSocket push

---

### M5: LLM Generation (2 hafta) ✅ TAMAMLANDI

##### [NEW] `apps/api/app/services/section_generator.py`
- Batch section generation with vLLM
- Metric injection pattern (`{{METRIC_CODE}}`)
- Post-processing: regex → Tiptap metricReference node

##### [NEW] `apps/api/app/services/hallucination_checker.py`
- İkinci LLM pass ile doğrulama
- `HallucinationWarning` tablosuna kayıt
- UI'da sarı highlight

##### [MODIFY] Worker — **birlikte karar ile**
- `services/worker/` içinde yeni ARQ job tanımları
- section_generation_job, hallucination_check_job, translation_job
- 120-180s timeout, 3 retry, exponential backoff (5s, 15s, 45s)

---

### M5.5: Orchestration Adaptasyonu (yeni milestone) ✅ TAMAMLANDI

> [!NOTE]
> Mevcut LangGraph orchestration katmanı yeni mimariye adapte edilecek. Multi-agentic yapı potansiyeli değerlendirilecek.

##### [MODIFY] `apps/api/app/orchestration/`
- Mevcut LangGraph graph scaffold korunacak
- Node'lar yeni servislere bağlanacak (vLLM client, embedding client, etc.)
- State model CLAUDE.md'deki yeni veri modeline göre güncellenecek
- Azure-specific node'lar lokal servislere yönlendirilecek

---

### M6: Tiptap + Y.js (3 hafta)

##### Frontend: Tiptap entegrasyonu (mevcut web app'e eklenir)
- Custom `metricReference` ProseMirror node
- Y.js collaboration extension + Hocuspocus WebSocket
- Version history panel + diff görünümü
- Threaded comments (SectionComment)

##### Backend: Y.js snapshot persistence
- Her 60s veya explicit save'de `ReportSectionVersion` oluşturma

---

### M7–M12: Sonraki Milestone'lar

| Milestone | Süre | Özet |
|---|---|---|
| **M7** LLM Edit + Undo | 1 hafta | Edit modal, preview (accept/reject), version chain undo |
| **M8** Bilingual | 1.5 hafta | TR→EN translation, glossary injection, locale formatting |
| **M9** YoY Cloning | 0.5 hafta | Clone from previous year, compare view |
| **M10** Review + Publish | 1 hafta | Single-stage review, PublishedReportSnapshot |
| **M11** Export | 0.5 hafta | DOCX (python-docx) + Markdown export |
| **M12** Polish + Cleanup | 1 hafta | E2E testler, **kullanılmayan legacy kod temizliği**, deployment docs |

---

## Services Değerlendirme Matrisi

> [!NOTE]
> Aşağıdaki servisler **hemen silinmeyecek**, özellik bazlı değerlendirilecek. İlgili milestone'da birlikte karar verilecek.

| Servis | Boyut | Potansiyel Kullanım | Ne zaman karar? |
|---|---|---|---|
| `report_factory.py` | 129KB | Template yapısı, section logic parçaları kullanılabilir | M5 |
| `integrations.py` | 63KB | Connector logic silinecek ama normalization patterns kalabilir | M3 |
| `verifier.py` | 7KB | Hallucination check'e dönüştürülebilir | M5 |
| `retrieval.py` | 15KB | pgvector-based retrieval'a adapte edilebilir | M1 |
| `report_pdf.py` | 14KB | PDF iptal edildi ama DOCX export'a referans olabilir | M11 |
| `blob_storage.py` | 3.7KB | MinIO'ya adapte edilebilir | M1 |
| `report_context.py` | 16KB | Report context logic kullanılabilir | M5 |
| `ocr_pipeline.py` | 11KB | Excel parsing'e referans olabilir | M3 |
| `job_queue.py` | 2.4KB | ARQ job queue — büyük olasılıkla korunacak | M5 |

---

## Verification Plan

### Automated Tests
1. **M1 sonrası:** `docker compose up --build` ile stack + yeni servisler ayağa kalkmalı
2. **M2 sonrası:** `alembic upgrade head` başarılı olmalı
3. **Her milestone sonrası:** `pnpm lint && pnpm typecheck && pnpm test` geçmeli
4. **M5 sonrası:** vLLM endpoint'ine generation + hallucination check testi
5. **M12:** E2E Playwright testleri

### Manual Verification
1. **M1:** compose.yaml stack + standalone kurulum dokümantasyonu doğrulama
2. **M3:** Örnek Excel upload ile Q&A pipeline test
3. **M5:** Türkçe prompt ile section generation kalitesi kontrolü
4. **M6:** Tiptap editörde real-time collaboration testi (2 tarayıcı)
5. **M10:** Uçtan uca: Q&A giriş → generation → edit → review → publish → export
