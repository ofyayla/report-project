"use client";

// Rapor taslakları listesi — her taslak için "Düzenle" butonu editöre yönlendirir.

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { CalendarDays, FileText, PenLine, Plus } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { EmptyState, SectionHeading, ShimmerBlock, StatusChip, SurfaceCard } from "@/components/workbench-ui";

// ── Types ────────────────────────────────────────────────────────

interface ReportDraft {
  id: string;
  reporting_year: number;
  report_type: string;
  language: string;
  status: string;
  created_at: string;
  updated_at: string;
}

// ── Mock data (backend hazır olana kadar) ────────────────────────

const MOCK_DRAFTS: ReportDraft[] = [
  {
    id: "demo",
    reporting_year: 2025,
    report_type: "annual_report",
    language: "tr",
    status: "draft",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: "demo-sustainability",
    reporting_year: 2025,
    report_type: "sustainability",
    language: "tr",
    status: "review",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
];

// ── API ──────────────────────────────────────────────────────────

function useDraftsQuery() {
  return useQuery<{ items: ReportDraft[] }>({
    queryKey: ["report-drafts"],
    queryFn: async () => {
      const res = await fetch("/api/reports/drafts");
      if (!res.ok) return { items: MOCK_DRAFTS }; // backend yoksa mock göster
      return res.json();
    },
    staleTime: 30_000,
  });
}

// ── Helpers ──────────────────────────────────────────────────────

function draftStatusTone(status: string) {
  if (status === "published") return "good" as const;
  if (status === "approved") return "good" as const;
  if (status === "review") return "attention" as const;
  return "neutral" as const;
}

const STATUS_LABELS: Record<string, string> = {
  draft: "Taslak",
  review: "İncelemede",
  approved: "Onaylandı",
  published: "Yayınlandı",
};

const TYPE_LABELS: Record<string, string> = {
  annual_report: "Faaliyet Raporu",
  sustainability: "Sürdürülebilirlik Raporu",
};

// ── Draft card ───────────────────────────────────────────────────

function DraftCard({ draft }: { draft: ReportDraft }) {
  return (
    <SurfaceCard className="flex items-center justify-between gap-4 px-5 py-4">
      <div className="flex min-w-0 items-center gap-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[rgba(59,130,246,0.08)]">
          <FileText className="h-5 w-5 text-blue-600" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold text-foreground">
            {TYPE_LABELS[draft.report_type] ?? draft.report_type} — {draft.reporting_year}
          </p>
          <div className="mt-1 flex items-center gap-2">
            <StatusChip tone={draftStatusTone(draft.status)}>
              {STATUS_LABELS[draft.status] ?? draft.status}
            </StatusChip>
            <span className="text-[12px] text-[color:var(--foreground-soft)]">
              {draft.language.toUpperCase()}
            </span>
            <span className="flex items-center gap-1 text-[12px] text-[color:var(--foreground-soft)]">
              <CalendarDays className="h-3 w-3" />
              {new Date(draft.updated_at).toLocaleDateString("tr-TR")}
            </span>
          </div>
        </div>
      </div>

      <Link href={`/reports/${draft.id}/edit`}>
        <Button size="sm" variant="outline" className="shrink-0 gap-1.5">
          <PenLine className="h-3.5 w-3.5" />
          Düzenle
        </Button>
      </Link>
    </SurfaceCard>
  );
}

// ── Page ─────────────────────────────────────────────────────────

export default function ReportsPage() {
  const { data, isLoading, error } = useDraftsQuery();

  return (
    <AppShell activePath="/reports" title="Raporlar" subtitle="Rapor taslakları">
      <div className="mx-auto max-w-3xl space-y-6 px-6 py-8">
        <SectionHeading
          eyebrow="Raporlar"
          title="Rapor Taslakları"
          description="Taslakları düzenlemek veya yeni taslak oluşturmak için aşağıdaki listeyi kullanın."
          action={
            <Link href="/reports/new">
              <Button size="sm" className="gap-1.5">
                <Plus className="h-3.5 w-3.5" />
                Yeni Rapor
              </Button>
            </Link>
          }
        />

        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <ShimmerBlock key={i} className="h-20" />
            ))}
          </div>
        ) : error ? (
          <EmptyState
            title="Taslaklar yüklenemedi"
            description={error instanceof Error ? error.message : "Sunucu hatası"}
          />
        ) : !data?.items.length ? (
          <EmptyState
            title="Henüz taslak yok"
            description="Yeni Rapor butonundan ilk taslağınızı oluşturun."
          />
        ) : (
          <div className="space-y-3">
            {data.items.map((draft) => (
              <DraftCard key={draft.id} draft={draft} />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
