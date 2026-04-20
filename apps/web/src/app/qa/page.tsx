"use client";

// Bu sayfa, Q&A pipeline ekranının ana deneyimini kurar.
// Pivot v3: Excel upload + manuel Q&A form + section mapping.

import { useCallback, useMemo, useState } from "react";
import {
  FileSpreadsheet,
  Loader2,
  MessageSquarePlus,
  Plus,
  Search,
  Trash2,
  Upload,
  CheckCircle2,
  Clock,
  Eye,
} from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import {
  SectionHeading,
  SurfaceCard,
  StatusChip,
  EmptyState,
  ShimmerBlock,
} from "@/components/workbench-ui";
import { cn } from "@/lib/utils";
import {
  useQASetsQuery,
  useCreateQASet,
  useDeleteQASet,
  useUpdateQASetReview,
  useQAItemsQuery,
  useCreateQAItem,
  useUpdateQAItem,
  useDeleteQAItem,
  useUploadExcel,
  type QASet,
  type QAItem,
} from "@/lib/api/qa";
import { useWorkspaceContext } from "@/lib/api/workspace-store";

// ── Status helpers ──────────────────────────────────────────────

function reviewStatusTone(status: string) {
  if (status === "approved") return "good" as const;
  if (status === "reviewed") return "attention" as const;
  return "neutral" as const;
}

function reviewStatusLabel(status: string) {
  if (status === "approved") return "Onaylandı";
  if (status === "reviewed") return "İncelendi";
  return "Bekliyor";
}

function reviewStatusIcon(status: string) {
  if (status === "approved") return CheckCircle2;
  if (status === "reviewed") return Eye;
  return Clock;
}

// ── Excel Upload Zone ───────────────────────────────────────────

function ExcelUploadZone({
  setId,
  onSuccess,
}: {
  setId: string;
  onSuccess?: () => void;
}) {
  const uploadMutation = useUploadExcel();
  const [dragOver, setDragOver] = useState(false);

  const handleFile = useCallback(
    async (file: File) => {
      try {
        await uploadMutation.mutateAsync({ setId, file });
        onSuccess?.();
      } catch {
        // error handled by mutation state
      }
    },
    [setId, uploadMutation, onSuccess],
  );

  return (
    <div
      className={cn(
        "rounded-[1.5rem] border-2 border-dashed px-6 py-8 text-center transition-all",
        dragOver
          ? "border-[color:var(--accent-strong)] bg-[color:var(--accent-soft)]"
          : "border-[color:var(--border)] bg-[color:var(--surface)] hover:border-[color:var(--accent)]",
      )}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files[0];
        if (file) void handleFile(file);
      }}
    >
      {uploadMutation.isPending ? (
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="size-8 animate-spin text-[color:var(--accent-strong)]" />
          <p className="text-[13px] font-medium text-[color:var(--foreground-soft)]">
            Excel dosyası işleniyor...
          </p>
        </div>
      ) : (
        <>
          <FileSpreadsheet className="mx-auto size-10 text-[color:var(--accent-strong)]" />
          <p className="mt-3 text-[14px] font-medium text-foreground">
            Excel dosyasını sürükleyin veya seçin
          </p>
          <p className="mt-1 text-[12px] text-[color:var(--foreground-soft)]">
            .xlsx veya .xls • Maksimum 10 MB
          </p>
          <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-full border border-[color:var(--border)] bg-white px-4 py-2 text-[13px] font-medium text-foreground transition hover:bg-[color:var(--surface)]">
            <Upload className="size-4" />
            Dosya Seç
            <input
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
              }}
            />
          </label>
        </>
      )}

      {uploadMutation.isSuccess && (
        <div className="mt-4 rounded-[1rem] bg-[rgba(31,122,74,0.08)] px-4 py-3 text-left">
          <p className="text-[13px] font-medium text-[color:var(--success)]">
            ✓ {uploadMutation.data.items_parsed} soru-cevap başarıyla yüklendi
          </p>
          {uploadMutation.data.items_skipped > 0 && (
            <p className="mt-1 text-[12px] text-[color:var(--foreground-soft)]">
              {uploadMutation.data.items_skipped} satır atlandı
            </p>
          )}
          {uploadMutation.data.warnings.length > 0 && (
            <ul className="mt-2 space-y-1">
              {uploadMutation.data.warnings.map((w, i) => (
                <li
                  key={i}
                  className="text-[11px] text-[color:var(--warning)]"
                >
                  ⚠ {w}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {uploadMutation.isError && (
        <p className="mt-4 text-[13px] text-[color:var(--destructive)]">
          ✗ Yükleme hatası:{" "}
          {uploadMutation.error instanceof Error
            ? uploadMutation.error.message
            : "Bilinmeyen hata"}
        </p>
      )}
    </div>
  );
}

// ── Add Item Form ───────────────────────────────────────────────

function AddItemForm({
  setId,
  onSuccess,
}: {
  setId: string;
  onSuccess?: () => void;
}) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [sections, setSections] = useState("");
  const createItem = useCreateQAItem();

  const handleSubmit = useCallback(async () => {
    if (!question.trim() || !answer.trim()) return;
    const sectionMapping = sections
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    await createItem.mutateAsync({
      setId,
      question: question.trim(),
      answer: answer.trim(),
      section_mapping: sectionMapping.length > 0 ? sectionMapping : undefined,
    });
    setQuestion("");
    setAnswer("");
    setSections("");
    onSuccess?.();
  }, [setId, question, answer, sections, createItem, onSuccess]);

  return (
    <div className="rounded-[1.5rem] border border-[color:var(--border)] bg-white/74 p-4">
      <p className="text-[13px] font-semibold text-foreground">
        Yeni Soru-Cevap Ekle
      </p>
      <div className="mt-3 space-y-3">
        <div>
          <label className="text-[11px] font-medium text-[color:var(--foreground-muted)] uppercase tracking-[0.1em]">
            Soru
          </label>
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Şirketin 2025 yılı Scope 2 emisyonları nedir?"
            className="mt-1 w-full rounded-[1rem] border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2.5 text-[13px] text-foreground placeholder:text-[color:var(--foreground-muted)] focus:border-[color:var(--accent)] focus:outline-none"
            rows={2}
          />
        </div>
        <div>
          <label className="text-[11px] font-medium text-[color:var(--foreground-muted)] uppercase tracking-[0.1em]">
            Cevap
          </label>
          <textarea
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="2025 yılında toplam 12.450 tCO2e Scope 2 emisyon kaydedilmiştir..."
            className="mt-1 w-full rounded-[1rem] border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2.5 text-[13px] text-foreground placeholder:text-[color:var(--foreground-muted)] focus:border-[color:var(--accent)] focus:outline-none"
            rows={3}
          />
        </div>
        <div>
          <label className="text-[11px] font-medium text-[color:var(--foreground-muted)] uppercase tracking-[0.1em]">
            Bölüm Eşleştirme (opsiyonel)
          </label>
          <input
            type="text"
            value={sections}
            onChange={(e) => setSections(e.target.value)}
            placeholder="CLIMATE_RISK, SCOPE2_EMISSIONS"
            className="mt-1 w-full rounded-[1rem] border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2.5 text-[13px] text-foreground placeholder:text-[color:var(--foreground-muted)] focus:border-[color:var(--accent)] focus:outline-none"
          />
          <p className="mt-1 text-[11px] text-[color:var(--foreground-muted)]">
            Virgülle ayırarak birden fazla bölüm kodu girebilirsiniz
          </p>
        </div>
        <Button
          onClick={() => void handleSubmit()}
          disabled={!question.trim() || !answer.trim() || createItem.isPending}
        >
          {createItem.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Plus className="size-4" />
          )}
          Ekle
        </Button>
      </div>
    </div>
  );
}

// ── Q&A Item Row ────────────────────────────────────────────────

function QAItemRow({
  item,
  index,
}: {
  item: QAItem;
  index: number;
}) {
  const deleteItem = useDeleteQAItem();

  return (
    <div className="rounded-[1.3rem] border border-[color:var(--border)] bg-white/74 px-4 py-3 transition hover:shadow-[0_4px_12px_rgba(0,0,0,0.04)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-[color:var(--accent-soft)] text-[11px] font-semibold text-[color:var(--accent-strong)]">
            {index + 1}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-foreground">
              {item.question}
            </p>
            <p className="mt-2 text-[12px] leading-5 text-[color:var(--foreground-soft)]">
              {item.answer}
            </p>
            {item.section_mapping && item.section_mapping.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {item.section_mapping.map((s) => (
                  <span
                    key={s}
                    className="rounded-full border border-[color:var(--border)] bg-[color:var(--surface)] px-2 py-0.5 text-[10px] font-medium text-[color:var(--foreground-soft)]"
                  >
                    {s}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void deleteItem.mutateAsync(item.id)}
          className="mt-0.5 rounded-full p-1.5 text-[color:var(--foreground-muted)] transition hover:bg-[rgba(191,101,90,0.08)] hover:text-[color:var(--destructive)]"
          aria-label="Sil"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
    </div>
  );
}

// ── Q&A Set Panel ───────────────────────────────────────────────

function QASetPanel({ qaSet }: { qaSet: QASet }) {
  const [expanded, setExpanded] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const itemsQuery = useQAItemsQuery(expanded ? qaSet.id : null);
  const deleteSet = useDeleteQASet();
  const updateReview = useUpdateQASetReview();
  const StatusIcon = reviewStatusIcon(qaSet.review_status);

  return (
    <SurfaceCard className="overflow-hidden">
      <div
        className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3.5"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-3">
          <StatusIcon className="size-5 text-[color:var(--accent-strong)]" />
          <div>
            <div className="flex items-center gap-2">
              <p className="text-[14px] font-semibold text-foreground">
                Q&A Set
              </p>
              <StatusChip tone={reviewStatusTone(qaSet.review_status)}>
                {reviewStatusLabel(qaSet.review_status)}
              </StatusChip>
              <span className="pill-surface">{qaSet.source}</span>
            </div>
            <p className="mt-0.5 text-[12px] text-[color:var(--foreground-soft)]">
              {qaSet.item_count} soru-cevap •{" "}
              {qaSet.original_filename ?? "Manuel giriş"} •{" "}
              {new Date(qaSet.created_at).toLocaleDateString("tr-TR")}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {qaSet.review_status !== "approved" && (
            <Button
              variant="outline"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                const nextStatus =
                  qaSet.review_status === "pending" ? "reviewed" : "approved";
                void updateReview.mutateAsync({
                  setId: qaSet.id,
                  status: nextStatus,
                });
              }}
            >
              {qaSet.review_status === "pending" ? "İncele" : "Onayla"}
            </Button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void deleteSet.mutateAsync(qaSet.id);
            }}
            className="rounded-full p-1.5 text-[color:var(--foreground-muted)] transition hover:bg-[rgba(191,101,90,0.08)] hover:text-[color:var(--destructive)]"
            aria-label="Set'i sil"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-[color:var(--border)] px-4 py-4">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setShowAddForm(!showAddForm);
                setShowUpload(false);
              }}
            >
              <MessageSquarePlus className="size-4" />
              Manuel Ekle
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setShowUpload(!showUpload);
                setShowAddForm(false);
              }}
            >
              <FileSpreadsheet className="size-4" />
              Excel Yükle
            </Button>
          </div>

          {showAddForm && (
            <div className="mt-4">
              <AddItemForm
                setId={qaSet.id}
                onSuccess={() => setShowAddForm(false)}
              />
            </div>
          )}

          {showUpload && (
            <div className="mt-4">
              <ExcelUploadZone
                setId={qaSet.id}
                onSuccess={() => setShowUpload(false)}
              />
            </div>
          )}

          <div className="mt-4 space-y-2">
            {itemsQuery.isLoading && (
              <div className="space-y-2">
                <ShimmerBlock className="h-16" />
                <ShimmerBlock className="h-16" />
                <ShimmerBlock className="h-16" />
              </div>
            )}
            {itemsQuery.data?.items.map((item, idx) => (
              <QAItemRow key={item.id} item={item} index={idx} />
            ))}
            {itemsQuery.data?.items.length === 0 && (
              <EmptyState
                title="Henüz soru-cevap yok"
                description="Excel yükleyin veya manuel ekleyin."
              />
            )}
          </div>
        </div>
      )}
    </SurfaceCard>
  );
}

// ── Main Page ───────────────────────────────────────────────────

export default function QAPage() {
  const workspace = useWorkspaceContext();
  // TODO: Gerçek draft ID workspace context'ten alınacak
  const draftId = workspace ? "draft-placeholder" : null;
  const setsQuery = useQASetsQuery(draftId);
  const createSet = useCreateQASet();

  return (
    <AppShell
      activePath="/qa"
      title="Soru-Cevap Merkezi"
      subtitle="Rapor üretimi için kullanılacak soru-cevap verilerini yönetin. Excel yükleyin veya manuel giriş yapın."
    >
      {!workspace ? (
        <SurfaceCard className="px-5 py-6">
          <SectionHeading
            eyebrow="Kurulum gerekli"
            title="Önce bir çalışma alanı oluşturun"
            description="Q&A pipeline'ı kullanmak için tenant ve project kurulumu yapılmalıdır."
          />
        </SurfaceCard>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <SectionHeading
              eyebrow="Veri girişi"
              title="Q&A Setleri"
              description="Her set bir Excel dosyası veya manuel giriş grubunu temsil eder."
            />
            <Button
              onClick={() =>
                draftId &&
                void createSet.mutateAsync({ report_draft_id: draftId })
              }
              disabled={createSet.isPending}
            >
              {createSet.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Plus className="size-4" />
              )}
              Yeni Set
            </Button>
          </div>

          {setsQuery.isLoading && (
            <div className="space-y-3">
              <ShimmerBlock className="h-20" />
              <ShimmerBlock className="h-20" />
            </div>
          )}

          {setsQuery.data?.items.map((qaSet) => (
            <QASetPanel key={qaSet.id} qaSet={qaSet} />
          ))}

          {setsQuery.data?.items.length === 0 && (
            <SurfaceCard className="px-5 py-8">
              <EmptyState
                title="Henüz Q&A seti oluşturulmadı"
                description="'Yeni Set' butonuna tıklayıp Excel yükleyin veya soruları manuel girin."
              />
            </SurfaceCard>
          )}
        </div>
      )}
    </AppShell>
  );
}
