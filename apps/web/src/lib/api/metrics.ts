// Bu modül, metric system API isteklerini tanımlar.

import type { UseQueryResult } from "@tanstack/react-query";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

const API_BASE = "/api";

// ── Types ───────────────────────────────────────────────────────

export interface Metric {
  id: string;
  report_draft_id: string;
  metric_code: string;
  display_name_tr: string;
  display_name_en: string | null;
  metric_type: string;
  unit: string | null;
  value_numeric: number | null;
  value_text: string | null;
  value_date: string | null;
  format_spec_tr: string | null;
  format_spec_en: string | null;
  formula: string | null;
  depends_on_metric_ids: string[] | null;
  metadata_json: Record<string, unknown> | null;
  display_value: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetricRevision {
  id: string;
  metric_id: string;
  changed_by_user_id: string | null;
  previous_value_numeric: number | null;
  previous_value_text: string | null;
  new_value_numeric: number | null;
  new_value_text: string | null;
  reason: string | null;
  created_at: string;
}

export interface ComputeResult {
  computed_count: number;
  errors: string[];
}

export interface BatchImportResult {
  created: number;
  updated: number;
  errors: string[];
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

// Metrics
export function useMetricsQuery(
  reportDraftId: string | null,
  opts?: { metricType?: string; search?: string },
): UseQueryResult<{ items: Metric[]; total: number }> {
  return useQuery({
    queryKey: ["metrics", reportDraftId, opts?.metricType, opts?.search],
    queryFn: () => {
      const params = new URLSearchParams({ report_draft_id: reportDraftId! });
      if (opts?.metricType) params.set("metric_type", opts.metricType);
      if (opts?.search) params.set("search", opts.search);
      return fetchJson(`${API_BASE}/metrics/?${params.toString()}`);
    },
    enabled: !!reportDraftId,
  });
}

export function useMetricQuery(metricId: string | null): UseQueryResult<Metric> {
  return useQuery({
    queryKey: ["metric", metricId],
    queryFn: () => fetchJson<Metric>(`${API_BASE}/metrics/${metricId}`),
    enabled: !!metricId,
  });
}

export function useCreateMetric() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      report_draft_id: string;
      metric_code: string;
      display_name_tr: string;
      display_name_en?: string;
      metric_type?: string;
      unit?: string;
      value_numeric?: number;
      value_text?: string;
      formula?: string;
    }) =>
      fetchJson<Metric>(`${API_BASE}/metrics/`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      void qc.invalidateQueries({ queryKey: ["metrics", vars.report_draft_id] });
    },
  });
}

export function useUpdateMetric() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      metricId,
      ...payload
    }: {
      metricId: string;
      value_numeric?: number;
      value_text?: string;
      display_name_tr?: string;
      unit?: string;
      formula?: string;
      revision_reason?: string;
    }) =>
      fetchJson<Metric>(`${API_BASE}/metrics/${metricId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["metrics"] });
      void qc.invalidateQueries({ queryKey: ["metric"] });
    },
  });
}

export function useDeleteMetric() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (metricId: string) =>
      fetch(`${API_BASE}/metrics/${metricId}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["metrics"] });
    },
  });
}

// Revisions
export function useMetricRevisionsQuery(
  metricId: string | null,
): UseQueryResult<{ items: MetricRevision[]; total: number }> {
  return useQuery({
    queryKey: ["metric-revisions", metricId],
    queryFn: () => fetchJson(`${API_BASE}/metrics/${metricId}/revisions`),
    enabled: !!metricId,
  });
}

// Compute
export function useComputeMetrics() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { report_draft_id: string; metric_codes?: string[] }) =>
      fetchJson<ComputeResult>(`${API_BASE}/metrics/compute`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["metrics"] });
    },
  });
}

// Batch Import
export function useBatchImportMetrics() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      report_draft_id: string;
      items: Array<{
        metric_code: string;
        display_name_tr: string;
        display_name_en?: string;
        metric_type?: string;
        unit?: string;
        value_numeric?: number;
        value_text?: string;
        formula?: string;
      }>;
    }) =>
      fetchJson<BatchImportResult>(`${API_BASE}/metrics/batch-import`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["metrics"] });
    },
  });
}
