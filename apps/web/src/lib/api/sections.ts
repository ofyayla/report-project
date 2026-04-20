// Bu modül, rapor bölümleri (ReportSection + ReportSectionVersion) API isteklerini tanımlar.

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

const API_BASE = "/api";

// ── Types ───────────────────────────────────────────────────────

export interface ReportSection {
  id: string;
  report_draft_id: string;
  section_code: string;
  title: string;
  status: string;
  ordinal: number;
  current_version_id: string | null;
  current_content_json: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface ReportSectionVersion {
  id: string;
  report_section_id: string;
  parent_version_id: string | null;
  content_json: Record<string, unknown> | null;
  generation_mode: "manual" | "llm_batch" | "llm_edit" | "translation";
  prompt_used: string | null;
  is_current: boolean;
  created_by_user_id: string | null;
  created_at: string;
}

export interface SectionComment {
  id: string;
  report_section_id: string;
  parent_comment_id: string | null;
  author_user_id: string;
  author_name?: string;
  content: string;
  anchor_json: { from: number; to: number } | null;
  resolved: boolean;
  replies?: SectionComment[];
  created_at: string;
}

export interface SaveVersionPayload {
  content_json: Record<string, unknown>;
  generation_mode?: "manual" | "llm_edit";
  prompt_used?: string;
}

export interface AddCommentPayload {
  content: string;
  parent_comment_id?: string;
  anchor_json?: { from: number; to: number };
}

// ── API helpers ─────────────────────────────────────────────────

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`${res.status} ${text}`);
  }
  return res.json() as Promise<T>;
}

// ── Mock sections (backend hazır olana kadar) ────────────────────

const MOCK_SECTIONS: ReportSection[] = [
  { id: "s1", report_draft_id: "demo", section_code: "yonetim_mesaji", title: "Yönetim Kurulu Başkanı'nın Mesajı", status: "draft", ordinal: 1, current_version_id: null, current_content_json: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: "s2", report_draft_id: "demo", section_code: "genel_bakis", title: "Bankamıza Genel Bakış", status: "draft", ordinal: 2, current_version_id: null, current_content_json: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: "s3", report_draft_id: "demo", section_code: "finansal_performans", title: "Finansal Performans", status: "review", ordinal: 3, current_version_id: null, current_content_json: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: "s4", report_draft_id: "demo", section_code: "surdurulebilirlik", title: "Sürdürülebilirlik Stratejisi", status: "draft", ordinal: 4, current_version_id: null, current_content_json: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: "s5", report_draft_id: "demo", section_code: "insan_kaynaklari", title: "İnsan Kaynakları", status: "draft", ordinal: 5, current_version_id: null, current_content_json: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: "s6", report_draft_id: "demo-sustainability", section_code: "cevre_politikasi", title: "Çevre Politikası", status: "draft", ordinal: 1, current_version_id: null, current_content_json: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: "s7", report_draft_id: "demo-sustainability", section_code: "karbon_ayak_izi", title: "Karbon Ayak İzi", status: "draft", ordinal: 2, current_version_id: null, current_content_json: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
];

// ── API functions ────────────────────────────────────────────────

export async function fetchSections(draftId: string): Promise<{ items: ReportSection[] }> {
  const res = await fetch(`${API_BASE}/reports/${draftId}/sections`);
  if (!res.ok) {
    // backend yoksa mock sections döndür
    return { items: MOCK_SECTIONS.filter((s) => s.report_draft_id === draftId) };
  }
  return res.json();
}

export function fetchSectionVersions(
  draftId: string,
  sectionId: string,
): Promise<{ items: ReportSectionVersion[] }> {
  return fetchJson(`${API_BASE}/reports/${draftId}/sections/${sectionId}/versions`);
}

export function saveNewVersion(
  draftId: string,
  sectionId: string,
  payload: SaveVersionPayload,
): Promise<ReportSectionVersion> {
  return fetchJson(`${API_BASE}/reports/${draftId}/sections/${sectionId}/versions`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function revertToVersion(
  draftId: string,
  sectionId: string,
  versionId: string,
): Promise<ReportSectionVersion> {
  return fetchJson(
    `${API_BASE}/reports/${draftId}/sections/${sectionId}/versions/${versionId}/revert`,
    { method: "POST" },
  );
}

export function fetchComments(
  draftId: string,
  sectionId: string,
): Promise<{ items: SectionComment[] }> {
  return fetchJson(`${API_BASE}/reports/${draftId}/sections/${sectionId}/comments`);
}

export function addComment(
  draftId: string,
  sectionId: string,
  payload: AddCommentPayload,
): Promise<SectionComment> {
  return fetchJson(`${API_BASE}/reports/${draftId}/sections/${sectionId}/comments`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function resolveComment(
  draftId: string,
  sectionId: string,
  commentId: string,
): Promise<SectionComment> {
  return fetchJson(
    `${API_BASE}/reports/${draftId}/sections/${sectionId}/comments/${commentId}/resolve`,
    { method: "POST" },
  );
}

// ── Hooks ────────────────────────────────────────────────────────

export function useSectionsQuery(draftId: string | null) {
  return useQuery({
    queryKey: ["sections", draftId],
    queryFn: () => fetchSections(draftId!),
    enabled: !!draftId,
    staleTime: 30_000,
  });
}

export function useSectionVersionsQuery(draftId: string | null, sectionId: string | null) {
  return useQuery({
    queryKey: ["section-versions", draftId, sectionId],
    queryFn: () => fetchSectionVersions(draftId!, sectionId!),
    enabled: !!draftId && !!sectionId,
    staleTime: 10_000,
  });
}

export function useSaveVersion(draftId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ sectionId, payload }: { sectionId: string; payload: SaveVersionPayload }) =>
      saveNewVersion(draftId, sectionId, payload),
    onSuccess(_, { sectionId }) {
      void qc.invalidateQueries({ queryKey: ["sections", draftId] });
      void qc.invalidateQueries({ queryKey: ["section-versions", draftId, sectionId] });
    },
  });
}

export function useRevertVersion(draftId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ sectionId, versionId }: { sectionId: string; versionId: string }) =>
      revertToVersion(draftId, sectionId, versionId),
    onSuccess(_, { sectionId }) {
      void qc.invalidateQueries({ queryKey: ["sections", draftId] });
      void qc.invalidateQueries({ queryKey: ["section-versions", draftId, sectionId] });
    },
  });
}

export function useCommentsQuery(draftId: string | null, sectionId: string | null) {
  return useQuery({
    queryKey: ["section-comments", draftId, sectionId],
    queryFn: () => fetchComments(draftId!, sectionId!),
    enabled: !!draftId && !!sectionId,
    staleTime: 15_000,
  });
}

export function useAddComment(draftId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ sectionId, payload }: { sectionId: string; payload: AddCommentPayload }) =>
      addComment(draftId, sectionId, payload),
    onSuccess(_, { sectionId }) {
      void qc.invalidateQueries({ queryKey: ["section-comments", draftId, sectionId] });
    },
  });
}

export function useResolveComment(draftId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ sectionId, commentId }: { sectionId: string; commentId: string }) =>
      resolveComment(draftId, sectionId, commentId),
    onSuccess(_, { sectionId }) {
      void qc.invalidateQueries({ queryKey: ["section-comments", draftId, sectionId] });
    },
  });
}
