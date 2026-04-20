"use client";

// Bu sayfa, metric system ekranının ana deneyimini kurar.
// Pivot v3: Metric CRUD, revision history, computed metrics, formula editor.

import { useCallback, useState } from "react";
import {
  Calculator,
  ChevronDown,
  ChevronRight,
  History,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  SectionHeading,
  ShimmerBlock,
  StatusChip,
  SurfaceCard,
} from "@/components/workbench-ui";
import { cn } from "@/lib/utils";
import {
  useMetricsQuery,
  useCreateMetric,
  useUpdateMetric,
  useDeleteMetric,
  useComputeMetrics,
  useMetricRevisionsQuery,
  type Metric,
  type MetricRevision,
} from "@/lib/api/metrics";
import { useWorkspaceContext } from "@/lib/api/workspace-store";

const TYPE_LABELS: Record<string, string> = {
  numeric: "Sayısal",
  text: "Metin",
  date: "Tarih",
  computed: "Hesaplanan",
};

function typeTone(t: string) {
  if (t === "computed") return "attention" as const;
  if (t === "numeric") return "good" as const;
  return "neutral" as const;
}

/* ── Revision Timeline ─────────────────────────────────────── */

function RevisionTimeline({ metricId }: { metricId: string }) {
  const { data, isLoading } = useMetricRevisionsQuery(metricId);

  if (isLoading) return <ShimmerBlock className="h-16 mt-2" />;
  if (!data?.items.length)
    return (
      <p className="mt-2 text-[11px] text-[color:var(--foreground-muted)]">
        Henüz değişiklik yok.
      </p>
    );

  return (
    <div className="mt-2 space-y-1.5">
      {data.items.slice(0, 10).map((r) => (
        <div
          key={r.id}
          className="flex items-start gap-2 rounded-[1rem] bg-[color:var(--surface)] px-3 py-2"
        >
          <History className="mt-0.5 size-3.5 shrink-0 text-[color:var(--foreground-muted)]" />
          <div className="min-w-0 flex-1 text-[11px]">
            <span className="font-medium text-foreground">
              {r.previous_value_numeric ?? r.previous_value_text ?? "–"} →{" "}
              {r.new_value_numeric ?? r.new_value_text ?? "–"}
            </span>
            {r.reason && (
              <span className="ml-1.5 text-[color:var(--foreground-soft)]">
                — {r.reason}
              </span>
            )}
            <span className="ml-1.5 text-[color:var(--foreground-muted)]">
              {new Date(r.created_at).toLocaleDateString("tr-TR")}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── Metric Row ────────────────────────────────────────────── */

function MetricRow({ metric }: { metric: Metric }) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState("");
  const [editReason, setEditReason] = useState("");
  const updateMetric = useUpdateMetric();
  const deleteMetric = useDeleteMetric();

  const startEdit = useCallback(() => {
    setEditValue(
      metric.value_numeric?.toString() ?? metric.value_text ?? "",
    );
    setEditReason("");
    setEditing(true);
  }, [metric]);

  const saveEdit = useCallback(async () => {
    const payload: Record<string, unknown> = {
      metricId: metric.id,
      revision_reason: editReason || undefined,
    };
    if (metric.metric_type === "numeric" || metric.metric_type === "computed") {
      payload.value_numeric = parseFloat(editValue);
    } else {
      payload.value_text = editValue;
    }
    await updateMetric.mutateAsync(payload as Parameters<typeof updateMetric.mutateAsync>[0]);
    setEditing(false);
  }, [metric, editValue, editReason, updateMetric]);

  const Chevron = expanded ? ChevronDown : ChevronRight;

  return (
    <div className="rounded-[1.3rem] border border-[color:var(--border)] bg-white/74 transition hover:shadow-[0_4px_12px_rgba(0,0,0,0.04)]">
      <div
        className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center gap-3">
          <Chevron className="size-4 text-[color:var(--foreground-muted)]" />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-semibold text-foreground">
                {metric.display_name_tr}
              </span>
              <span className="rounded-full border border-[color:var(--border)] bg-[color:var(--surface)] px-2 py-0.5 text-[10px] font-medium text-[color:var(--foreground-muted)]">
                {metric.metric_code}
              </span>
              <StatusChip tone={typeTone(metric.metric_type)}>
                {TYPE_LABELS[metric.metric_type] ?? metric.metric_type}
              </StatusChip>
            </div>
            {metric.formula && (
              <p className="mt-0.5 text-[11px] text-[color:var(--foreground-muted)]">
                Formül: {metric.formula}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[18px] font-semibold tracking-[-0.04em] text-foreground">
            {metric.display_value ?? "–"}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void deleteMetric.mutateAsync(metric.id);
            }}
            className="rounded-full p-1.5 text-[color:var(--foreground-muted)] transition hover:bg-[rgba(191,101,90,0.08)] hover:text-[color:var(--destructive)]"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-[color:var(--border)] px-4 py-3 space-y-3">
          {/* Inline Edit */}
          {!editing ? (
            <Button variant="outline" size="sm" onClick={startEdit}>
              Değer Düzenle
            </Button>
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="text-[10px] font-medium uppercase tracking-[0.1em] text-[color:var(--foreground-muted)]">
                  Yeni Değer
                </label>
                <input
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  className="mt-1 block w-40 rounded-[0.75rem] border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-[13px] focus:border-[color:var(--accent)] focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[10px] font-medium uppercase tracking-[0.1em] text-[color:var(--foreground-muted)]">
                  Sebep (opsiyonel)
                </label>
                <input
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Düzeltme nedeni"
                  className="mt-1 block w-56 rounded-[0.75rem] border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-[13px] focus:border-[color:var(--accent)] focus:outline-none"
                />
              </div>
              <Button size="sm" onClick={() => void saveEdit()} disabled={updateMetric.isPending}>
                {updateMetric.isPending ? <Loader2 className="size-3.5 animate-spin" /> : "Kaydet"}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setEditing(false)}>
                İptal
              </Button>
            </div>
          )}

          {/* Detail Grid */}
          <div className="grid gap-2 sm:grid-cols-3">
            {[
              ["Birim", metric.unit],
              ["Tip", TYPE_LABELS[metric.metric_type]],
              ["Format", metric.format_spec_tr],
            ].map(([label, val]) => (
              <div key={label} className="rounded-[1rem] bg-[color:var(--surface)] px-3 py-2">
                <p className="text-[10px] uppercase tracking-[0.12em] text-[color:var(--foreground-muted)]">
                  {label}
                </p>
                <p className="mt-1 text-[13px] font-medium text-foreground">
                  {val || "–"}
                </p>
              </div>
            ))}
          </div>

          {/* Revision Timeline */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[color:var(--foreground-muted)]">
              Değişiklik Geçmişi
            </p>
            <RevisionTimeline metricId={metric.id} />
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Add Metric Form ───────────────────────────────────────── */

function AddMetricForm({
  draftId,
  onDone,
}: {
  draftId: string;
  onDone: () => void;
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState("numeric");
  const [unit, setUnit] = useState("");
  const [value, setValue] = useState("");
  const [formula, setFormula] = useState("");
  const create = useCreateMetric();

  const submit = useCallback(async () => {
    if (!code.trim() || !name.trim()) return;
    await create.mutateAsync({
      report_draft_id: draftId,
      metric_code: code.trim().toUpperCase(),
      display_name_tr: name.trim(),
      metric_type: type,
      unit: unit || undefined,
      value_numeric: type === "numeric" && value ? parseFloat(value) : undefined,
      value_text: type === "text" && value ? value : undefined,
      formula: type === "computed" && formula ? formula : undefined,
    });
    setCode(""); setName(""); setUnit(""); setValue(""); setFormula("");
    onDone();
  }, [draftId, code, name, type, unit, value, formula, create, onDone]);

  return (
    <SurfaceCard className="px-4 py-4">
      <p className="text-[13px] font-semibold text-foreground">Yeni Metrik</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="SCOPE2_EMISSIONS"
          className="rounded-[0.75rem] border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-[13px] focus:border-[color:var(--accent)] focus:outline-none" />
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Kapsam 2 Emisyonları"
          className="rounded-[0.75rem] border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-[13px] focus:border-[color:var(--accent)] focus:outline-none" />
        <select value={type} onChange={(e) => setType(e.target.value)}
          className="rounded-[0.75rem] border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-[13px] focus:border-[color:var(--accent)] focus:outline-none">
          <option value="numeric">Sayısal</option>
          <option value="text">Metin</option>
          <option value="date">Tarih</option>
          <option value="computed">Hesaplanan</option>
        </select>
        <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="tCO2e"
          className="rounded-[0.75rem] border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-[13px] focus:border-[color:var(--accent)] focus:outline-none" />
        {type !== "computed" && (
          <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="12450"
            className="rounded-[0.75rem] border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-[13px] focus:border-[color:var(--accent)] focus:outline-none" />
        )}
        {type === "computed" && (
          <input value={formula} onChange={(e) => setFormula(e.target.value)}
            placeholder="{SCOPE1} + {SCOPE2}"
            className="rounded-[0.75rem] border border-[color:var(--border)] bg-[color:var(--surface)] px-3 py-2 text-[13px] focus:border-[color:var(--accent)] focus:outline-none" />
        )}
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={() => void submit()} disabled={!code.trim() || !name.trim() || create.isPending}>
          {create.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
          Oluştur
        </Button>
        <Button variant="outline" size="sm" onClick={onDone}>İptal</Button>
      </div>
    </SurfaceCard>
  );
}

/* ── Main Page ─────────────────────────────────────────────── */

export default function MetricsPage() {
  const workspace = useWorkspaceContext();
  const draftId = workspace ? "draft-placeholder" : null;
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<string>("");
  const [showAdd, setShowAdd] = useState(false);

  const metricsQuery = useMetricsQuery(draftId, {
    metricType: filterType || undefined,
    search: search || undefined,
  });
  const compute = useComputeMetrics();

  const metrics = metricsQuery.data?.items ?? [];
  const numericCount = metrics.filter((m) => m.metric_type === "numeric").length;
  const computedCount = metrics.filter((m) => m.metric_type === "computed").length;

  return (
    <AppShell
      activePath="/metrics"
      title="Metrik Merkezi"
      subtitle="Rapordaki tüm sayısal ve hesaplanan metrikleri tek noktadan yönetin. Değişiklik geçmişi otomatik tutulur."
    >
      {!workspace ? (
        <SurfaceCard className="px-5 py-6">
          <SectionHeading eyebrow="Kurulum gerekli" title="Önce bir çalışma alanı oluşturun"
            description="Metrik sistemini kullanmak için tenant ve project kurulumu yapılmalıdır." />
        </SurfaceCard>
      ) : (
        <div className="space-y-4">
          {/* Stats Strip */}
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["Toplam Metrik", metrics.length, "good"],
              ["Sayısal", numericCount, "good"],
              ["Hesaplanan", computedCount, "attention"],
            ].map(([label, val, tone]) => (
              <div key={label as string}
                className="rounded-[1.35rem] border border-[rgba(23,22,19,0.06)] bg-[linear-gradient(180deg,#f8f4ed_0%,#ffffff_100%)] px-3.5 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[color:var(--foreground-muted)]">
                  {label as string}
                </p>
                <p className="mt-1.5 text-[24px] font-semibold tracking-[-0.06em] text-foreground">
                  {val as number}
                </p>
              </div>
            ))}
          </div>

          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[color:var(--foreground-muted)]" />
                <input value={search} onChange={(e) => setSearch(e.target.value)}
                  placeholder="Metrik ara..."
                  className="w-56 rounded-full border border-[color:var(--border)] bg-white pl-9 pr-3 py-2 text-[13px] focus:border-[color:var(--accent)] focus:outline-none" />
              </div>
              <select value={filterType} onChange={(e) => setFilterType(e.target.value)}
                className="rounded-full border border-[color:var(--border)] bg-white px-3 py-2 text-[13px] focus:border-[color:var(--accent)] focus:outline-none">
                <option value="">Tümü</option>
                <option value="numeric">Sayısal</option>
                <option value="text">Metin</option>
                <option value="computed">Hesaplanan</option>
              </select>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => draftId && void compute.mutateAsync({ report_draft_id: draftId })}
                disabled={compute.isPending}>
                {compute.isPending ? <Loader2 className="size-4 animate-spin" /> : <Calculator className="size-4" />}
                Hesapla
              </Button>
              <Button onClick={() => setShowAdd(true)}>
                <Plus className="size-4" /> Yeni Metrik
              </Button>
            </div>
          </div>

          {compute.isSuccess && (
            <div className="rounded-[1rem] bg-[rgba(31,122,74,0.08)] px-4 py-2.5 text-[12px] text-[color:var(--success)]">
              ✓ {compute.data.computed_count} metrik hesaplandı
              {compute.data.errors.length > 0 && (
                <span className="ml-2 text-[color:var(--warning)]">
                  ({compute.data.errors.length} hata)
                </span>
              )}
            </div>
          )}

          {showAdd && draftId && (
            <AddMetricForm draftId={draftId} onDone={() => setShowAdd(false)} />
          )}

          {/* Metric List */}
          {metricsQuery.isLoading && (
            <div className="space-y-2">
              <ShimmerBlock className="h-16" />
              <ShimmerBlock className="h-16" />
              <ShimmerBlock className="h-16" />
            </div>
          )}

          <div className="space-y-2">
            {metrics.map((m) => (
              <MetricRow key={m.id} metric={m} />
            ))}
          </div>

          {!metricsQuery.isLoading && metrics.length === 0 && (
            <SurfaceCard className="px-5 py-8">
              <EmptyState title="Henüz metrik oluşturulmadı"
                description="'Yeni Metrik' butonuyla sayısal veya hesaplanan metrik ekleyin." />
            </SurfaceCard>
          )}
        </div>
      )}
    </AppShell>
  );
}
