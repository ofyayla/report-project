"use client";

// Rapor bölümü editör sayfası.
// Layout: sol (section listesi) | orta (Tiptap editör) | sağ (versiyon / yorum paneli)

import { useState, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import {
  ChevronRight,
  Clock,
  History,
  Loader2,
  MessageSquare,
  PenLine,
  Save,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { ShimmerBlock, StatusChip } from "@/components/workbench-ui";
import { SectionEditor } from "@/components/editor/section-editor";
import { VersionHistoryPanel } from "@/components/editor/version-history-panel";
import { CommentPanel } from "@/components/editor/comment-panel";
import { useCollabProvider, type CollabStatus } from "@/components/editor/use-collab-provider";
import { cn } from "@/lib/utils";
import {
  useSectionsQuery,
  useSaveVersion,
  type ReportSection,
} from "@/lib/api/sections";
import { useWorkspaceContext } from "@/lib/api/workspace-store";

// ── Collab status badge ───────────────────────────────────────────

function CollabStatusBadge({ status }: { status: CollabStatus }) {
  if (status === "connected")
    return (
      <span className="flex items-center gap-1.5 text-[12px] text-emerald-600">
        <Wifi className="h-3.5 w-3.5" />
        Canlı
      </span>
    );
  if (status === "connecting")
    return (
      <span className="flex items-center gap-1.5 text-[12px] text-[color:var(--foreground-soft)]">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Bağlanıyor…
      </span>
    );
  return (
    <span className="flex items-center gap-1.5 text-[12px] text-amber-600">
      <WifiOff className="h-3.5 w-3.5" />
      Çevrimdışı
    </span>
  );
}

// ── Section list item ─────────────────────────────────────────────

function SectionListItem({
  section,
  isActive,
  onClick,
}: {
  section: ReportSection;
  isActive: boolean;
  onClick: () => void;
}) {
  const tone =
    section.status === "approved"
      ? ("good" as const)
      : section.status === "review"
        ? ("attention" as const)
        : ("neutral" as const);

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors",
        isActive
          ? "bg-[rgba(59,130,246,0.08)] ring-1 ring-[rgba(59,130,246,0.2)]"
          : "hover:bg-[rgba(23,22,19,0.04)]",
      )}
    >
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[rgba(23,22,19,0.06)] text-[10px] font-semibold text-[color:var(--foreground-soft)]">
        {section.ordinal}
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "truncate text-[13px] font-medium leading-5",
            isActive ? "text-blue-700" : "text-foreground",
          )}
        >
          {section.title}
        </p>
        <div className="mt-1 flex items-center gap-1.5">
          <StatusChip tone={tone}>{section.status}</StatusChip>
          {section.current_version_id && (
            <span className="text-[11px] text-[color:var(--foreground-soft)]">
              <Clock className="inline h-3 w-3 mr-0.5" />
              v
            </span>
          )}
        </div>
      </div>
      <ChevronRight
        className={cn(
          "mt-0.5 h-3.5 w-3.5 shrink-0 transition-transform",
          isActive ? "rotate-90 text-blue-600" : "text-[color:var(--foreground-soft)] opacity-0 group-hover:opacity-100",
        )}
      />
    </button>
  );
}

// ── Right panel tab type ──────────────────────────────────────────

type RightTab = "versions" | "comments" | null;

// ── Main page ─────────────────────────────────────────────────────

export default function ReportEditPage() {
  const params = useParams<{ draftId: string }>();
  const draftId = params.draftId;

  const workspace = useWorkspaceContext();
  // Hocuspocus JWT token — auth sistemi hazır olunca buraya bağlanacak
  const token = typeof window !== "undefined"
    ? (sessionStorage.getItem("hocuspocus_token") ?? "dev-token")
    : null;

  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<RightTab>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);

  const pendingContentRef = useRef<Record<string, unknown> | null>(null);

  const { data: sectionsData, isLoading: sectionsLoading } = useSectionsQuery(draftId);
  const saveVersion = useSaveVersion(draftId);

  const activeSection = sectionsData?.items.find((s) => s.id === activeSectionId) ?? null;

  // Y.js + Hocuspocus bağlantısı — aktif bölüm değişince yeni document oluşturulur
  const documentName = activeSectionId ? `section:${activeSectionId}` : "";
  const { ydoc, provider, status: collabStatus } = useCollabProvider({
    documentName,
    token,
  });

  const handleEditorChange = useCallback((contentJson: Record<string, unknown>) => {
    pendingContentRef.current = contentJson;
  }, []);

  const handleSave = useCallback(async () => {
    if (!activeSectionId || !pendingContentRef.current) return;
    setIsSaving(true);
    try {
      await saveVersion.mutateAsync({
        sectionId: activeSectionId,
        payload: { content_json: pendingContentRef.current, generation_mode: "manual" },
      });
      setLastSaved(new Date());
      pendingContentRef.current = null;
    } finally {
      setIsSaving(false);
    }
  }, [activeSectionId, saveVersion]);

  const toggleTab = (tab: RightTab) =>
    setRightTab((prev) => (prev === tab ? null : tab));

  return (
    <AppShell activePath="/reports" title="Editör" subtitle={activeSection?.title ?? "Bölüm seçin"}>
      <div className="flex h-[calc(100vh-56px)] overflow-hidden">
        {/* ── Sol: Section listesi ──────────────────────────────── */}
        <aside className="flex w-64 shrink-0 flex-col border-r border-border bg-[rgba(23,22,19,0.02)]">
          <div className="border-b border-border px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-[color:var(--foreground-soft)]">
              Bölümler
            </p>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
            {sectionsLoading ? (
              <div className="space-y-2 p-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <ShimmerBlock key={i} className="h-12" />
                ))}
              </div>
            ) : !sectionsData?.items.length ? (
              <p className="px-3 py-4 text-[13px] text-[color:var(--foreground-soft)]">
                Bölüm bulunamadı.
              </p>
            ) : (
              sectionsData.items.map((section) => (
                <SectionListItem
                  key={section.id}
                  section={section}
                  isActive={section.id === activeSectionId}
                  onClick={() => setActiveSectionId(section.id)}
                />
              ))
            )}
          </div>
        </aside>

        {/* ── Orta: Editör ─────────────────────────────────────── */}
        <main className="flex min-w-0 flex-1 flex-col">
          {/* Editör header */}
          <div className="flex shrink-0 items-center gap-3 border-b border-border bg-white px-5 py-2.5">
            <div className="flex-1 min-w-0">
              {activeSection ? (
                <div className="flex items-center gap-2">
                  <PenLine className="h-4 w-4 shrink-0 text-[color:var(--foreground-soft)]" />
                  <h1 className="truncate text-[14px] font-semibold text-foreground">
                    {activeSection.title}
                  </h1>
                </div>
              ) : (
                <p className="text-[13px] text-[color:var(--foreground-soft)]">
                  Sol panelden bir bölüm seçin
                </p>
              )}
            </div>

            {activeSection && (
              <div className="flex items-center gap-3">
                <CollabStatusBadge status={collabStatus} />

                {lastSaved && (
                  <span className="text-[12px] text-[color:var(--foreground-soft)]">
                    {lastSaved.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })} kaydedildi
                  </span>
                )}

                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleSave}
                  disabled={isSaving}
                  className="gap-1.5 text-[13px]"
                >
                  {isSaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Kaydet
                </Button>
              </div>
            )}

            {/* Sağ panel toggle butonları */}
            {activeSection && (
              <div className="flex items-center gap-1 border-l border-border pl-3">
                <button
                  type="button"
                  onClick={() => toggleTab("versions")}
                  title="Versiyon geçmişi"
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded transition-colors",
                    rightTab === "versions"
                      ? "bg-[rgba(23,22,19,0.1)] text-foreground"
                      : "text-[color:var(--foreground-soft)] hover:bg-[rgba(23,22,19,0.06)]",
                  )}
                >
                  <History className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleTab("comments")}
                  title="Yorumlar"
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded transition-colors",
                    rightTab === "comments"
                      ? "bg-[rgba(23,22,19,0.1)] text-foreground"
                      : "text-[color:var(--foreground-soft)] hover:bg-[rgba(23,22,19,0.06)]",
                  )}
                >
                  <MessageSquare className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Editör alanı */}
          <div className="flex-1 overflow-y-auto bg-[rgba(23,22,19,0.015)] p-6">
            {!activeSection ? (
              <div className="flex h-full items-center justify-center">
                <div className="text-center">
                  <PenLine className="mx-auto h-10 w-10 text-[color:var(--foreground-soft)] opacity-40" />
                  <p className="mt-3 text-[14px] text-[color:var(--foreground-soft)]">
                    Düzenlemek için sol panelden bir bölüm seçin
                  </p>
                </div>
              </div>
            ) : (
              <SectionEditor
                key={activeSectionId} // yeni section seçilince editor sıfırlanır
                ydoc={ydoc}
                provider={provider}
                currentUserName="Kullanıcı"
                placeholder={`${activeSection.title} bölümünü buraya yazın…`}
                onChange={handleEditorChange}
                className="min-h-[480px] shadow-sm"
              />
            )}
          </div>
        </main>

        {/* ── Sağ: Versiyon / Yorum paneli ─────────────────────── */}
        {rightTab && activeSectionId && (
          <aside className="flex w-80 shrink-0 flex-col border-l border-border bg-white">
            <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-2.5">
              <p className="text-[13px] font-semibold text-foreground">
                {rightTab === "versions" ? "Versiyon Geçmişi" : "Yorumlar"}
              </p>
              <button
                type="button"
                onClick={() => setRightTab(null)}
                className="flex h-6 w-6 items-center justify-center rounded text-[color:var(--foreground-soft)] hover:bg-[rgba(23,22,19,0.06)] hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              {rightTab === "versions" ? (
                <VersionHistoryPanel draftId={draftId} sectionId={activeSectionId} />
              ) : (
                <CommentPanel draftId={draftId} sectionId={activeSectionId} />
              )}
            </div>
          </aside>
        )}
      </div>
    </AppShell>
  );
}
