"use client";

import { CheckCircle2, Clock, RotateCcw, Loader2, GitBranch } from "lucide-react";
import { ShimmerBlock } from "@/components/workbench-ui";
import { cn } from "@/lib/utils";
import {
  useSectionVersionsQuery,
  useRevertVersion,
  type ReportSectionVersion,
} from "@/lib/api/sections";

const MODE_LABELS: Record<ReportSectionVersion["generation_mode"], string> = {
  manual: "Manuel",
  llm_batch: "LLM Toplu",
  llm_edit: "LLM Düzenleme",
  translation: "Çeviri",
};

const MODE_COLOR: Record<ReportSectionVersion["generation_mode"], string> = {
  manual: "text-foreground",
  llm_batch: "text-blue-600",
  llm_edit: "text-purple-600",
  translation: "text-emerald-600",
};

function formatRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Az önce";
  if (mins < 60) return `${mins} dk önce`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} sa önce`;
  return new Date(iso).toLocaleDateString("tr-TR");
}

interface VersionItemProps {
  version: ReportSectionVersion;
  onRevert: (versionId: string) => void;
  isReverting: boolean;
}

function VersionItem({ version, onRevert, isReverting }: VersionItemProps) {
  return (
    <div
      className={cn(
        "group relative flex gap-3 px-4 py-3 hover:bg-[rgba(23,22,19,0.03)]",
        version.is_current && "bg-[rgba(59,130,246,0.04)]",
      )}
    >
      {/* Timeline dot */}
      <div className="mt-0.5 flex flex-col items-center">
        <div
          className={cn(
            "h-2 w-2 rounded-full",
            version.is_current ? "bg-blue-500" : "bg-[rgba(23,22,19,0.2)]",
          )}
        />
        <div className="w-px flex-1 bg-[rgba(23,22,19,0.08)]" />
      </div>

      <div className="flex-1 min-w-0 pb-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className={cn("text-[12px] font-semibold", MODE_COLOR[version.generation_mode])}>
              {MODE_LABELS[version.generation_mode]}
            </span>
            {version.is_current && (
              <span className="ml-2 rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                Güncel
              </span>
            )}
          </div>

          {!version.is_current && (
            <button
              type="button"
              onClick={() => onRevert(version.id)}
              disabled={isReverting}
              title="Bu versiyona geri al"
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[color:var(--foreground-soft)] opacity-0 transition-opacity hover:bg-[rgba(23,22,19,0.06)] hover:text-foreground group-hover:opacity-100 disabled:pointer-events-none"
            >
              {isReverting ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RotateCcw className="h-3 w-3" />
              )}
              Geri al
            </button>
          )}
        </div>

        <div className="mt-1 flex items-center gap-2 text-[11px] text-[color:var(--foreground-soft)]">
          <Clock className="h-3 w-3 shrink-0" />
          <span>{formatRelative(version.created_at)}</span>
        </div>

        {version.prompt_used && (
          <p className="mt-1.5 line-clamp-2 rounded bg-[rgba(23,22,19,0.04)] px-2 py-1 text-[11px] italic text-[color:var(--foreground-soft)]">
            "{version.prompt_used}"
          </p>
        )}
      </div>
    </div>
  );
}

interface VersionHistoryPanelProps {
  draftId: string;
  sectionId: string;
}

export function VersionHistoryPanel({ draftId, sectionId }: VersionHistoryPanelProps) {
  const { data, isLoading } = useSectionVersionsQuery(draftId, sectionId);
  const revert = useRevertVersion(draftId);

  const handleRevert = (versionId: string) => {
    revert.mutate({ sectionId, versionId });
  };

  if (isLoading) {
    return (
      <div className="space-y-3 p-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <ShimmerBlock key={i} className="h-14" />
        ))}
      </div>
    );
  }

  if (!data?.items.length) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
        <GitBranch className="h-8 w-8 text-[color:var(--foreground-soft)] opacity-40" />
        <p className="text-[13px] text-[color:var(--foreground-soft)]">
          Henüz kaydedilmiş versiyon yok.
          <br />
          İlk kayıt sonrası burada görünecek.
        </p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-border">
      {data.items.map((version) => (
        <VersionItem
          key={version.id}
          version={version}
          onRevert={handleRevert}
          isReverting={revert.isPending && revert.variables?.versionId === version.id}
        />
      ))}
    </div>
  );
}
