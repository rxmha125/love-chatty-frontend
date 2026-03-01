export const AI_CONTACT_UUID = "00000000-0000-4000-8000-000000000001";
export const isAiContactUuid = (value: string | null | undefined) =>
  String(value || "").trim() === AI_CONTACT_UUID;

export type AiRealtimePhase = "thinking" | "streaming" | "done" | "error";

export interface AiStreamPreviewState {
  streamId: string;
  content: string;
  thinking: string;
  model: string | null;
  done: boolean;
  error?: string | null;
  metrics?: AiRealtimeMetrics | null;
}

export interface AiRealtimeMetrics {
  endpoint?: string | null;
  stream_mode?: string | null;
  total_duration_ms?: number | null;
  first_token_ms?: number | null;
  chunk_count?: number | null;
  output_chars?: number | null;
  thinking_chars?: number | null;
  eval_count?: number | null;
  prompt_eval_count?: number | null;
  eval_duration_ms?: number | null;
  prompt_eval_duration_ms?: number | null;
  load_duration_ms?: number | null;
  provider?: string | null;
  requested_model?: string | null;
  resolved_model?: string | null;
  model_preset?: string | null;
  fallback_model_used?: boolean | null;
  fallback_api_key_index?: number | null;
  fallback_api_key_rotated?: boolean | null;
  api_key_pool_size?: number | null;
  web_searched?: boolean | null;
  web_searched_at?: string | null;
  two_pass_search?: boolean | null;
  search_strategy?: string | null;
  search_query?: string | null;
  search_mode?: string | null;
  search_result_count?: number | null;
  search_sources_count?: number | null;
}

export interface AiRealtimeStatus {
  streamId: string;
  phase: AiRealtimePhase;
  model: string | null;
  message: string;
  error: string | null;
  updatedAt: number;
  metrics?: AiRealtimeMetrics | null;
}

export const toAiRealtimeMetrics = (payload: unknown): AiRealtimeMetrics | null => {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const source = payload as Record<string, unknown>;
  return {
    endpoint: String(source.endpoint || "").trim() || null,
    stream_mode: String(source.stream_mode || "").trim() || null,
    total_duration_ms: Number.isFinite(Number(source.total_duration_ms))
      ? Number(source.total_duration_ms)
      : null,
    first_token_ms: Number.isFinite(Number(source.first_token_ms))
      ? Number(source.first_token_ms)
      : null,
    chunk_count: Number.isFinite(Number(source.chunk_count)) ? Number(source.chunk_count) : null,
    output_chars: Number.isFinite(Number(source.output_chars)) ? Number(source.output_chars) : null,
    thinking_chars: Number.isFinite(Number(source.thinking_chars)) ? Number(source.thinking_chars) : null,
    eval_count: Number.isFinite(Number(source.eval_count)) ? Number(source.eval_count) : null,
    prompt_eval_count: Number.isFinite(Number(source.prompt_eval_count))
      ? Number(source.prompt_eval_count)
      : null,
    eval_duration_ms: Number.isFinite(Number(source.eval_duration_ms))
      ? Number(source.eval_duration_ms)
      : null,
    prompt_eval_duration_ms: Number.isFinite(Number(source.prompt_eval_duration_ms))
      ? Number(source.prompt_eval_duration_ms)
      : null,
    load_duration_ms: Number.isFinite(Number(source.load_duration_ms))
      ? Number(source.load_duration_ms)
      : null,
    provider: String(source.provider || "").trim() || null,
    requested_model: String(source.requested_model || "").trim() || null,
    resolved_model: String(source.resolved_model || "").trim() || null,
    model_preset: String(source.model_preset || "").trim() || null,
    fallback_model_used:
      typeof source.fallback_model_used === "boolean" ? source.fallback_model_used : null,
    fallback_api_key_index: Number.isFinite(Number(source.fallback_api_key_index))
      ? Number(source.fallback_api_key_index)
      : null,
    fallback_api_key_rotated:
      typeof source.fallback_api_key_rotated === "boolean" ? source.fallback_api_key_rotated : null,
    api_key_pool_size: Number.isFinite(Number(source.api_key_pool_size))
      ? Number(source.api_key_pool_size)
      : null,
    web_searched: typeof source.web_searched === "boolean" ? source.web_searched : null,
    web_searched_at: String(source.web_searched_at || "").trim() || null,
    two_pass_search: typeof source.two_pass_search === "boolean" ? source.two_pass_search : null,
    search_strategy: String(source.search_strategy || "").trim() || null,
    search_query: String(source.search_query || "").trim() || null,
    search_mode: String(source.search_mode || "").trim() || null,
    search_result_count: Number.isFinite(Number(source.search_result_count))
      ? Number(source.search_result_count)
      : null,
    search_sources_count: Number.isFinite(Number(source.search_sources_count))
      ? Number(source.search_sources_count)
      : null,
  };
};

export const toAiRealtimeStatus = (payload: unknown): AiRealtimeStatus | null => {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const source = payload as Record<string, unknown>;
  const streamId = String(source.streamId || source.stream_id || "").trim() || "ai-stream";
  const rawPhase = String(source.status || source.phase || "thinking").trim().toLowerCase();
  const allowedPhases: AiRealtimePhase[] = ["thinking", "streaming", "done", "error"];
  const phase = allowedPhases.includes(rawPhase as AiRealtimePhase)
    ? (rawPhase as AiRealtimePhase)
    : "thinking";
  const model = String(source.model || "").trim() || null;
  const message = String(source.message || "").trim();
  const error = String(source.error || "").trim() || null;
  const metrics = toAiRealtimeMetrics(source.metrics);
  const updatedRaw = String(source.updatedAt || source.updated_at || "").trim();
  const updatedAtParsed = updatedRaw ? Date.parse(updatedRaw) : NaN;

  return {
    streamId,
    phase,
    model,
    message,
    error,
    updatedAt: Number.isFinite(updatedAtParsed) ? updatedAtParsed : Date.now(),
    metrics,
  };
};
