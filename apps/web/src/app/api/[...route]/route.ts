import { NextResponse } from "next/server";

const mockTenantId = "mock-tenant";
const mockProjectId = "mock-project";

export async function GET(request: Request, { params }: { params: Promise<{ route: string[] }> }) {
  const resolvedParams = await params;
  const path = resolvedParams.route.join("/");
  
  if (path === "dashboard/overview") {
    return NextResponse.json({
      hero: {
        tenant_name: "Mock Tenant Inc.",
        company_name: "Sustainability Core",
        project_name: "Mock Project 2025",
        project_code: "MOCK2025",
        sector: "Technology",
        headquarters: "Istanbul",
        reporting_currency: "TRY",
        blueprint_version: "v1.0",
        readiness_label: "Ready",
        readiness_score: 95,
        summary: "This is a mock dashboard to preview the UI without the backend.",
        logo_uri: null,
        primary_color: "#10b981",
        accent_color: "#3b82f6"
      },
      metrics: [
        { key: "run-throughput", label: "Run throughput", display_value: "12", detail: "4 published in recent cycle", status: "good", trend: [{ label: "1 Apr", value: 1 }, { label: "5 Apr", value: 4 }] },
        { key: "publish-ready", label: "Publish ready", display_value: "3", detail: "Runs cleared for controlled publish", status: "good", trend: [] },
        { key: "report-quality", label: "Report quality", display_value: "92.5", detail: "Average package quality score", status: "good", trend: [{ label: "Run 1", value: 85 }, { label: "Run 2", value: 92.5 }] },
        { key: "evidence-assets", label: "Evidence assets", display_value: "450", detail: "300 extraction records • 150 visuals", status: "good", trend: [] }
      ],
      pipeline: [
        { lane_id: "sync", label: "Sync", count: 3, total: 3, ratio: 1.0, status: "good", description: "Connectors synced." },
        { lane_id: "generate", label: "Generate", count: 12, total: 12, ratio: 1.0, status: "good", description: "Runs past initial orchestration." },
        { lane_id: "review", label: "Review", count: 2, total: 12, ratio: 0.16, status: "attention", description: "Triage pending." },
        { lane_id: "package", label: "Package", count: 1, total: 12, ratio: 0.08, status: "neutral", description: "Currently running package generation." },
        { lane_id: "publish", label: "Publish", count: 4, total: 12, ratio: 0.33, status: "good", description: "Final packages published." }
      ],
      connector_health: [
        { connector_id: "conn-1", connector_type: "sap_odata", display_name: "SAP ERP", status: "active", auth_mode: "oauth2", support_tier: "certified", certified_variant: "v2", health_band: "green", last_preflight_at_utc: new Date().toISOString(), last_preview_sync_at_utc: new Date().toISOString(), assigned_agent_status: "online", last_synced_at_utc: new Date().toISOString(), job_status: "completed", current_stage: "Idle", record_count: 5000, inserted_count: 1000, updated_count: 4000, freshness_hours: 2, status_tone: "good" }
      ],
      risks: [{ risk_id: "r1", title: "Review Backlog", severity: "attention", count: 2, detail: "There are runs pending human approval." }],
      schedule: [{ item_id: "s1", title: "Next Auto Sync", subtitle: "Scheduled daily sync", slot_label: "Today 18:00 UTC", status: "good", run_id: null }],
      artifact_health: [{ artifact_type: "report_pdf", label: "Report PDF", available: 4, total_runs: 12, completion_ratio: 0.33 }],
      activity_feed: [{ activity_id: "a1", title: "Sync Completed", detail: "SAP ERP synced successfully.", category: "system", status: "good", occurred_at_utc: new Date().toISOString() }],
      run_queue: [{ run_id: "run-1", report_run_status: "published", active_node: "done", publish_ready: true, human_approval: "approved", package_status: "completed", report_quality_score: 95, latest_sync_at_utc: new Date().toISOString(), visual_generation_status: "completed" }],
      generated_at_utc: new Date().toISOString()
    });
  }

  if (path === "dashboard/notifications") {
    return NextResponse.json({ items: [], generated_at_utc: new Date().toISOString() });
  }

  if (path === "catalog/workspace-context") {
    return NextResponse.json({
      tenant: { id: mockTenantId, name: "Mock Tenant", slug: "mock-tenant", status: "active" },
      project: { id: mockProjectId, tenant_id: mockTenantId, name: "Mock Project", code: "MOCK", reporting_currency: "TRY", status: "active" },
      company_profile: { id: "cp-1", legal_name: "Mock Company", sector: "Tech", headquarters: "Earth", description: "Mock Description", ceo_name: "CEO", ceo_message: "Message", sustainability_approach: "Approach", is_configured: true },
      brand_kit: { id: "bk-1", brand_name: "MockBrand", logo_uri: null, primary_color: "#000", secondary_color: "#fff", accent_color: "#555", font_family_headings: "Arial", font_family_body: "Arial", tone_name: "Professional", is_configured: true },
      integrations: [{ id: "conn-1", connector_type: "sap_odata", display_name: "SAP ERP", status: "active", support_tier: "certified", certified_variant: null, product_version: null, health_band: "green", assigned_agent_status: null, last_discovered_at: null, last_preflight_at: null, last_preview_sync_at: null, last_synced_at: new Date().toISOString() }],
      blueprint_version: "v1.0",
      factory_readiness: { is_ready: true, company_profile_ready: true, brand_kit_ready: true, blockers: [] }
    });
  }

  if (path.startsWith("integrations/connectors/")) {
    return NextResponse.json({
      id: "conn-1", connector_type: "sap_odata", display_name: "SAP ERP", auth_mode: "oauth2", base_url: "https://mock.sap.com", resource_path: "/odata", status: "active", mapping_version: "1", certified_variant: "v2", product_version: "2024", support_tier: "certified", connectivity_mode: "cloud", credential_ref: "cred-1", health_band: "green", health_status: { score: 100, band: "green", metrics: [{ key: "latency", label: "Latency", score: 100, status: "good", detail: "25ms" }], operator_message: "All good", support_hint: "None", recommended_action: "None", retryable: false, support_matrix_version: "1.0" }, assigned_agent_id: null, normalization_policy: {}, connection_profile: { service_url: "https://mock.sap.com" }
    });
  }

  if (path === "runs") {
    return NextResponse.json({
      items: [{ run_id: "run-1", report_run_status: "published", active_node: "done", publish_ready: true, human_approval: "approved", package_status: "completed", report_quality_score: 95, latest_sync_at_utc: new Date().toISOString(), visual_generation_status: "completed", report_pdf: { artifact_id: "pdf-1" } }],
      total: 1, page: 1, size: 50
    });
  }
  
  if (path.match(/^runs\/[a-zA-Z0-9-]+\/package-status$/)) {
    return NextResponse.json({ status: "completed", message: "Package is ready." });
  }

  if (path.match(/^runs\/[a-zA-Z0-9-]+\/triage-report$/)) {
    return NextResponse.json({
      run_id: "run-1",
      total_claims: 15,
      failed_claims: 0,
      unsure_claims: 2,
      critical_issues: 0,
      ready_to_publish: true
    });
  }

  if (path === "metrics" || path === "metrics/") {
    return NextResponse.json({
      items: [
        { id: "metric-1", report_draft_id: "run-1", metric_code: "E_SCOPE2_TCO2E", display_name_tr: "Scope 2 Emisyonları", display_name_en: "Scope 2 Emissions", metric_type: "numeric", unit: "tCO2e", value_numeric: 1250.5, value_text: null, value_date: null, format_spec_tr: null, format_spec_en: null, formula: null, depends_on_metric_ids: null, metadata_json: {}, display_value: "1250.5", created_at: new Date().toISOString(), updated_at: new Date().toISOString() }
      ],
      total: 1
    });
  }
  
  if (path === "qa/sets") {
    return NextResponse.json({
      items: [
        { id: "qa-1", report_draft_id: "run-1", source: "Manual", original_filename: null, review_status: "pending", item_count: 5, created_at: new Date().toISOString() }
      ],
      total: 1
    });
  }
  
  if (path.match(/^qa\/sets\/[a-zA-Z0-9-]+\/items$/)) {
    return NextResponse.json({
      items: [
        { id: "item-1", qa_set_id: "qa-1", question: "Mock question?", answer: "Mock answer.", section_mapping: ["TSRS1"], ordinal: 1, created_at: new Date().toISOString() }
      ],
      total: 1
    });
  }

  if (path === "glossary" || path === "glossary/") {
    return NextResponse.json({ items: [], total: 0 });
  }
  
  if (path.match(/^documents\/[a-zA-Z0-9-]+\/extractions\/[a-zA-Z0-9-]+$/)) {
    return NextResponse.json({ extraction_id: "ext-1", source_document_id: "doc-1", status: "completed", provider: "mock-ocr", extraction_mode: "ocr", quality_score: 99, chunk_count: 10, error_message: null, started_at: new Date().toISOString(), completed_at: new Date().toISOString() });
  }

  if (path.match(/^documents\/[a-zA-Z0-9-]+\/extractions\/[a-zA-Z0-9-]+\/index-status$/)) {
    return NextResponse.json({ extraction_id: "ext-1", source_document_id: "doc-1", status: "completed", index_provider: "mock-search", index_name: "mock-index", indexed_chunk_count: 10, error_message: null });
  }

  return NextResponse.json({ message: "Mock GET endpoint not implemented for " + path }, { status: 404 });
}

export async function POST(request: Request, { params }: { params: Promise<{ route: string[] }> }) {
  const resolvedParams = await params;
  const path = resolvedParams.route.join("/");

  if (path === "catalog/workspaces/bootstrap") {
    const body = await request.json();
    return NextResponse.json({
      tenant: { id: mockTenantId, name: body.tenant_name, slug: body.tenant_slug },
      project: { id: mockProjectId, name: body.project_name, code: body.project_code, reporting_currency: body.reporting_currency },
      company_profile: { id: "cp-1", legal_name: body.company_profile.legal_name, sector: body.company_profile.sector, headquarters: body.company_profile.headquarters, description: body.company_profile.description, ceo_name: body.company_profile.ceo_name, ceo_message: body.company_profile.ceo_message, sustainability_approach: body.company_profile.sustainability_approach },
      brand_kit: { id: "bk-1", brand_name: body.brand_kit.brand_name, logo_uri: body.brand_kit.logo_uri, primary_color: body.brand_kit.primary_color, secondary_color: body.brand_kit.secondary_color, accent_color: body.brand_kit.accent_color, font_family_headings: body.brand_kit.font_family_headings, font_family_body: body.brand_kit.font_family_body, tone_name: body.brand_kit.tone_name },
      integrations: [],
      blueprint_version: "v1",
      factory_readiness: { is_ready: true, company_profile_ready: true, brand_kit_ready: true, blockers: [] },
      tenant_created: true, project_created: true
    });
  }

  if (path === "retrieval/query") {
    return NextResponse.json({
      retrieval_run_id: "ret-run-1",
      evidence: [
        { evidence_id: "ev-1", source_document_id: "doc-1", chunk_id: "chk-1", page: 1, text: "Mock evidence returned for the retrieval query.", score_dense: 0.9, score_sparse: 0.8, score_final: 0.85, metadata: {} }
      ],
      diagnostics: { backend: "mock", retrieval_mode: "hybrid", top_k: 10, result_count: 1, filter_hit_count: 0, coverage: 100, best_score: 0.85, quality_gate_passed: true, latency_ms: 120, index_name: "mock-index", applied_filters: {} }
    });
  }

  if (path === "documents/upload") {
    return NextResponse.json({ document_id: "doc-1", tenant_id: mockTenantId, project_id: mockProjectId, filename: "mock-evidence.pdf", document_type: "invoice", storage_uri: "mock://storage", checksum: "123", mime_type: "application/pdf", status: "uploaded", ingested_at: new Date().toISOString() });
  }

  if (path.match(/^documents\/[a-zA-Z0-9-]+\/extract$/)) {
    return NextResponse.json({ extraction_id: "ext-1", source_document_id: "doc-1", status: "completed", provider: "mock", quality_score: 99, extracted_text_uri: null, raw_payload_uri: null, chunk_count: 10 });
  }

  if (path.match(/^documents\/[a-zA-Z0-9-]+\/extract\/queue$/)) {
    return NextResponse.json({ extraction_id: "ext-1", source_document_id: "doc-1", status: "queued", queue_job_id: "job-1" });
  }

  if (path === "runs") {
    return NextResponse.json({ run_id: "run-2" });
  }

  if (path.match(/^runs\/[a-zA-Z0-9-]+\/execute$/)) {
    return NextResponse.json({ status: "running" });
  }

  if (path === "metrics" || path === "metrics/") {
    const body = await request.json();
    return NextResponse.json({ id: "metric-new", ...body, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  }

  if (path === "metrics/compute") {
    return NextResponse.json({ computed_count: 1, errors: [] });
  }

  if (path === "metrics/batch-import") {
    return NextResponse.json({ created: 1, updated: 0, errors: [] });
  }

  return NextResponse.json({ message: "Mock POST endpoint not implemented for " + path }, { status: 404 });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ route: string[] }> }) {
  const resolvedParams = await params;
  const path = resolvedParams.route.join("/");

  if (path.match(/^metrics\/[a-zA-Z0-9-]+$/)) {
    return NextResponse.json({ status: "success" });
  }

  if (path.match(/^qa\/sets\/[a-zA-Z0-9-]+\/review$/)) {
    return NextResponse.json({ status: "success" });
  }

  if (path.match(/^qa\/items\/[a-zA-Z0-9-]+$/)) {
    return NextResponse.json({ status: "success" });
  }

  return NextResponse.json({ message: "Mock PATCH endpoint not implemented for " + path }, { status: 404 });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ route: string[] }> }) {
  const resolvedParams = await params;
  const path = resolvedParams.route.join("/");

  if (path.match(/^metrics\/[a-zA-Z0-9-]+$/)) {
    return new NextResponse(null, { status: 204 });
  }

  if (path.match(/^qa\/sets\/[a-zA-Z0-9-]+$/)) {
    return new NextResponse(null, { status: 204 });
  }

  if (path.match(/^qa\/items\/[a-zA-Z0-9-]+$/)) {
    return new NextResponse(null, { status: 204 });
  }

  return NextResponse.json({ message: "Mock DELETE endpoint not implemented for " + path }, { status: 404 });
}
