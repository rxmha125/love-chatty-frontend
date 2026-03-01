import { Activity, AlertTriangle, Gauge, RotateCcw, ShieldCheck, Wand2 } from "lucide-react";
import { AiRealtimeMetrics, AiRealtimeStatus } from "@/lib/ai";
import { cn } from "@/lib/utils";

interface AiObservabilityPanelProps {
  metrics: AiRealtimeMetrics | null;
  status: AiRealtimeStatus | null;
}

const metricLabel = (value: number | null | undefined, suffix = "") => {
  if (!Number.isFinite(Number(value))) {
    return "-";
  }
  return `${Math.round(Number(value))}${suffix}`;
};

const tinyBadgeClass = "inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300";

const AiObservabilityPanel = ({ metrics, status }: AiObservabilityPanelProps) => {
  if (!metrics && !status) {
    return null;
  }

  const phase = status?.phase || "done";
  const hasError = phase === "error";
  const provider = String(metrics?.provider || "").trim() || null;
  const preset = String(metrics?.model_preset || "").trim() || null;
  const resolvedModel = String(metrics?.resolved_model || metrics?.requested_model || status?.model || "").trim() || null;
  const fallbackModelUsed = metrics?.fallback_model_used === true;
  const keyRotated = metrics?.fallback_api_key_rotated === true;
  const fallbackKeyIndex = Number.isFinite(Number(metrics?.fallback_api_key_index))
    ? Number(metrics?.fallback_api_key_index)
    : null;
  const webSearched = metrics?.web_searched === true;
  const twoPass = metrics?.two_pass_search === true;

  return (
    <div className="w-full rounded-2xl border border-white/10 bg-card/60 p-3 shadow-sm backdrop-blur-xl">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div
            className={cn(
              "flex h-6 w-6 items-center justify-center rounded-full",
              hasError ? "bg-rose-500/20 text-rose-200" : "bg-primary/20 text-primary",
            )}
          >
            {hasError ? <AlertTriangle className="h-3.5 w-3.5" /> : <Activity className="h-3.5 w-3.5" />}
          </div>
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-zinc-300">AI Observability</p>
        </div>
        <span className="text-[10px] text-zinc-400">{status?.model || resolvedModel || "model: -"}</span>
      </div>

      <div className="mb-2 flex flex-wrap gap-1.5">
        {provider ? <span className={tinyBadgeClass}>provider: {provider}</span> : null}
        {preset ? <span className={tinyBadgeClass}><Wand2 className="h-3 w-3" /> {preset}</span> : null}
        {fallbackModelUsed ? <span className={tinyBadgeClass}>fallback model</span> : null}
        {keyRotated ? (
          <span className={tinyBadgeClass}>
            <RotateCcw className="h-3 w-3" /> key #{fallbackKeyIndex || "?"}
          </span>
        ) : null}
        {webSearched ? (
          <span className={tinyBadgeClass}>
            <ShieldCheck className="h-3 w-3" /> web searched{twoPass ? " • 2-pass" : ""}
          </span>
        ) : null}
      </div>

      {resolvedModel ? (
        <div className="mb-2 rounded-xl border border-white/8 bg-background/30 px-2.5 py-2 text-[11px] text-zinc-300">
          <p className="truncate">resolved model: {resolvedModel}</p>
          {metrics?.requested_model && metrics.requested_model !== resolvedModel ? (
            <p className="mt-1 truncate text-zinc-500">requested: {metrics.requested_model}</p>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl border border-white/8 bg-background/30 px-2.5 py-2">
          <p className="text-[10px] uppercase tracking-[0.08em] text-zinc-500">Total</p>
          <p className="mt-1 text-zinc-100">{metricLabel(metrics?.total_duration_ms, "ms")}</p>
        </div>
        <div className="rounded-xl border border-white/8 bg-background/30 px-2.5 py-2">
          <p className="text-[10px] uppercase tracking-[0.08em] text-zinc-500">First token</p>
          <p className="mt-1 text-zinc-100">{metricLabel(metrics?.first_token_ms, "ms")}</p>
        </div>
        <div className="rounded-xl border border-white/8 bg-background/30 px-2.5 py-2">
          <p className="text-[10px] uppercase tracking-[0.08em] text-zinc-500">Chunks</p>
          <p className="mt-1 text-zinc-100">{metricLabel(metrics?.chunk_count)}</p>
        </div>
        <div className="rounded-xl border border-white/8 bg-background/30 px-2.5 py-2">
          <p className="text-[10px] uppercase tracking-[0.08em] text-zinc-500">Output chars</p>
          <p className="mt-1 text-zinc-100">{metricLabel(metrics?.output_chars)}</p>
        </div>
      </div>

      <div className="mt-2 flex items-center gap-2 rounded-xl border border-white/8 bg-background/30 px-2.5 py-2">
        <Gauge className="h-3.5 w-3.5 text-zinc-400" />
        <p className="truncate text-[11px] text-zinc-400">
          {metrics?.endpoint ? `endpoint: ${metrics.endpoint}` : "endpoint: -"}
        </p>
      </div>
    </div>
  );
};

export default AiObservabilityPanel;
