# Standalone Kurulum ve Çalıştırma Rehberi

Bu dokümantasyon, projenin Docker Compose dışında standalone olarak çalıştırılması için gereken adımları açıklar.

---

## Servis Bağımlılık Haritası

```mermaid
flowchart TD
    Web[Next.js Web App :3000] --> API[FastAPI API :8000]
    API --> PG[PostgreSQL + pgvector :5432]
    API --> Redis[Redis :6379]
    API --> vLLM[vLLM :8821]
    API --> Jina[Jina Embedding]
    API --> MinIO[MinIO :9000]
    Worker[ARQ Worker] --> PG
    Worker --> Redis
    Worker --> vLLM
    Collab[Hocuspocus :1234] --> PG
    Collab --> Redis
    Web --> Collab
```

## Ön Koşullar

| Servis | Minimum Versiyon | Not |
|---|---|---|
| PostgreSQL + pgvector | 16 + pgvector 0.7+ | `CREATE EXTENSION vector;` gerekli |
| Redis | 7+ | AOF persistence önerilir |
| Node.js | 22+ | Hocuspocus ve Next.js için |
| Python | 3.11+ | FastAPI backend için |
| vLLM | 0.6+ | GPU sunucuda çalışır (H100/H200) |

---

## 1. PostgreSQL + pgvector

### Docker ile
```bash
docker run -d --name pgvector \
  -e POSTGRES_DB=sustainability \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -p 5432:5432 \
  pgvector/pgvector:pg16
```

### Extension aktivasyonu
```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

### Collab server için tablo
```sql
CREATE TABLE IF NOT EXISTS collab_documents (
    document_name TEXT PRIMARY KEY,
    yjs_state BYTEA,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

### Bağlantı testi
```bash
psql postgresql://postgres:postgres@localhost:5432/sustainability -c "SELECT 1;"
```

---

## 2. Redis

### Docker ile
```bash
docker run -d --name redis \
  -p 6379:6379 \
  redis:7-alpine redis-server --appendonly yes
```

### On-premise instance (mevcut)
```
Host: 10.144.100.204
Port: 46379
Password: (env'den)
```

### Bağlantı testi
```bash
redis-cli -h localhost -p 6379 PING
```

---

## 3. MinIO

### Docker ile
```bash
docker run -d --name minio \
  -p 9000:9000 -p 9001:9001 \
  -e MINIO_ROOT_USER=minioadmin \
  -e MINIO_ROOT_PASSWORD=minioadmin \
  minio/minio server /data --console-address ":9001"
```

### Bucket oluşturma
```bash
mc alias set local http://localhost:9000 minioadmin minioadmin
mc mb local/report-assets
```

---

## 4. vLLM (GPU Sunucu)

vLLM ayrı bir GPU sunucuda çalışır. API endpoint'i `http://<gpu-host>:8821/v1`.

### Başlatma (H100/H200)
```bash
vllm serve Qwen/Qwen3.6-35B-A3B-FP8 \
  --host 0.0.0.0 --port 8821 \
  --tensor-parallel-size 1
```

### Bağlantı testi
```bash
curl http://localhost:8821/v1/models
```

---

## 5. FastAPI Backend

```bash
cd apps/api
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

---

## 6. ARQ Worker

```bash
cd services/worker
pip install -e .
python -m arq worker.app.WorkerSettings
```

---

## 7. Hocuspocus Collab Server

```bash
cd apps/collab-server
npm install
npm run build
npm start
```

Dev modda:
```bash
npm run dev
```

---

## 8. Next.js Web App

```bash
pnpm install
pnpm --filter web dev
```

---

## Health Check Kontrol Listesi

| Servis | URL / Komut | Beklenen |
|---|---|---|
| PostgreSQL | `psql ... -c "SELECT 1"` | `1` |
| pgvector ext | `SELECT extversion FROM pg_extension WHERE extname='vector'` | `0.7.x` |
| Redis | `redis-cli PING` | `PONG` |
| MinIO | `http://localhost:9001` (console) | Web UI |
| vLLM | `GET http://localhost:8821/v1/models` | Model listesi |
| API | `GET http://localhost:8000/health/ready` | `200 OK` |
| Collab | `http://localhost:1234` | `200 OK` |
| Web | `http://localhost:3000` | Next.js sayfası |

---

## Environment Variables

Tüm servisler `.env` dosyasından okur. Standalone çalışmada her servisin `.env` yolunu ayarlayın veya environment variable olarak verin:

```bash
# Kök .env dosyası
cp .env.example .env
# Gereken değerleri düzenleyin
```

Kritik değişkenler:
- `DATABASE_URL` — PostgreSQL bağlantı string'i
- `REDIS_URL` — Redis bağlantı string'i
- `VLLM_BASE_URL` — vLLM API endpoint
- `PGVECTOR_*` — pgvector bağlantı bilgileri
- `JINA_EMBEDDING_BASE` — Jina Embedding endpoint
- `MINIO_*` — MinIO bağlantı bilgileri
