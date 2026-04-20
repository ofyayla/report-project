// Bu modül, Q&A pipeline ve glossary API isteklerini tanımlar.

import type { UseQueryResult } from "@tanstack/react-query";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

const API_BASE = "/api";

// ── Types ───────────────────────────────────────────────────────

export interface QASet {
  id: string;
  report_draft_id: string;
  source: string;
  original_filename: string | null;
  review_status: string;
  item_count: number;
  created_at: string;
}

export interface QAItem {
  id: string;
  qa_set_id: string;
  question: string;
  answer: string;
  section_mapping: string[] | null;
  ordinal: number;
  created_at: string;
}

export interface ExcelUploadResult {
  qa_set_id: string;
  items_parsed: number;
  items_skipped: number;
  warnings: string[];
}

export interface GlossaryEntry {
  id: string;
  tenant_id: string;
  term_tr: string;
  term_en: string;
  context: string | null;
  is_mandatory: boolean;
  created_at: string;
}

// ── API Functions ───────────────────────────────────────────────

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`API error ${res.status}: ${body}`);
  }
  return res.json() as Promise<T>;
}

// Q&A Sets
export function useQASetsQuery(reportDraftId: string | null): UseQueryResult<{ items: QASet[]; total: number }> {
  return useQuery({
    queryKey: ["qa-sets", reportDraftId],
    queryFn: () => fetchJson(`${API_BASE}/qa/sets?report_draft_id=${reportDraftId}`),
    enabled: !!reportDraftId,
  });
}

export function useCreateQASet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { report_draft_id: string; source?: string }) =>
      fetchJson<QASet>(`${API_BASE}/qa/sets`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      void qc.invalidateQueries({ queryKey: ["qa-sets", vars.report_draft_id] });
    },
  });
}

export function useDeleteQASet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (setId: string) =>
      fetch(`${API_BASE}/qa/sets/${setId}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["qa-sets"] });
    },
  });
}

export function useUpdateQASetReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ setId, status }: { setId: string; status: string }) =>
      fetchJson<QASet>(`${API_BASE}/qa/sets/${setId}/review`, {
        method: "PATCH",
        body: JSON.stringify({ review_status: status }),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["qa-sets"] });
    },
  });
}

// Excel Upload
export function useUploadExcel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ setId, file }: { setId: string; file: File }) => {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`${API_BASE}/qa/sets/${setId}/upload-excel`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`Upload error ${res.status}: ${body}`);
      }
      return res.json() as Promise<ExcelUploadResult>;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["qa-sets"] });
      void qc.invalidateQueries({ queryKey: ["qa-items"] });
    },
  });
}

// Q&A Items
export function useQAItemsQuery(setId: string | null): UseQueryResult<{ items: QAItem[]; total: number }> {
  return useQuery({
    queryKey: ["qa-items", setId],
    queryFn: () => fetchJson(`${API_BASE}/qa/sets/${setId}/items`),
    enabled: !!setId,
  });
}

export function useCreateQAItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ setId, ...payload }: { setId: string; question: string; answer: string; section_mapping?: string[] }) =>
      fetchJson<QAItem>(`${API_BASE}/qa/sets/${setId}/items`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      void qc.invalidateQueries({ queryKey: ["qa-items", vars.setId] });
      void qc.invalidateQueries({ queryKey: ["qa-sets"] });
    },
  });
}

export function useUpdateQAItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, ...payload }: { itemId: string; question?: string; answer?: string; section_mapping?: string[] }) =>
      fetchJson<QAItem>(`${API_BASE}/qa/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["qa-items"] });
    },
  });
}

export function useDeleteQAItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      fetch(`${API_BASE}/qa/items/${itemId}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["qa-items"] });
      void qc.invalidateQueries({ queryKey: ["qa-sets"] });
    },
  });
}

// Glossary
export function useGlossaryQuery(tenantId: string | null, search?: string): UseQueryResult<{ items: GlossaryEntry[]; total: number }> {
  return useQuery({
    queryKey: ["glossary", tenantId, search],
    queryFn: () => {
      const params = new URLSearchParams({ tenant_id: tenantId! });
      if (search) params.set("search", search);
      return fetchJson(`${API_BASE}/glossary/?${params.toString()}`);
    },
    enabled: !!tenantId,
  });
}

export function useCreateGlossaryEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tenantId, ...payload }: { tenantId: string; term_tr: string; term_en: string; context?: string; is_mandatory?: boolean }) =>
      fetchJson<GlossaryEntry>(`${API_BASE}/glossary/?tenant_id=${tenantId}`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["glossary"] });
    },
  });
}

export function useDeleteGlossaryEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (entryId: string) =>
      fetch(`${API_BASE}/glossary/${entryId}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["glossary"] });
    },
  });
}
