import { useEffect, useMemo, useState } from "react";
import { Brain, Loader2, RefreshCw, Save, Search, Shield } from "lucide-react";
import { aiApi, AiControlSnapshot, AiControlSettings } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const clampPercent = (value: number) => {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, Math.round(value)));
};

const usagePercent = (used: number, limit: number) => {
  const safeLimit = Number(limit);
  if (!Number.isFinite(safeLimit) || safeLimit <= 0) {
    return 0;
  }
  return clampPercent((Number(used || 0) / safeLimit) * 100);
};

const toPresetLabel = (preset: string) => {
  const value = String(preset || "").trim().toLowerCase();
  if (value === "fast") return "Fast";
  if (value === "best") return "Best";
  return "Balanced";
};

const AiControlsPanel = () => {
  const [snapshot, setSnapshot] = useState<AiControlSnapshot | null>(null);
  const [form, setForm] = useState<AiControlSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [saveText, setSaveText] = useState<string | null>(null);

  const load = async () => {
    setIsLoading(true);
    setErrorText(null);
    try {
      const next = await aiApi.getSettings();
      setSnapshot(next);
      setForm(next.settings);
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Could not load AI settings");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSave = async () => {
    if (!form) {
      return;
    }
    setIsSaving(true);
    setErrorText(null);
    setSaveText(null);
    try {
      const payload: Partial<AiControlSettings> = {
        model_preset: form.model_preset,
        budget_guard_enabled: Boolean(form.budget_guard_enabled),
        monthly_request_limit: Math.max(1, Math.floor(Number(form.monthly_request_limit || 1))),
        monthly_search_limit: Math.max(1, Math.floor(Number(form.monthly_search_limit || 1))),
        monthly_cost_usd_limit: Math.max(0.1, Number(form.monthly_cost_usd_limit || 0.1)),
      };
      const next = await aiApi.saveSettings(payload);
      setSnapshot(next);
      setForm(next.settings);
      setSaveText("Saved");
      setTimeout(() => setSaveText((prev) => (prev === "Saved" ? null : prev)), 1600);
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Could not save AI settings");
    } finally {
      setIsSaving(false);
    }
  };

  const usageRows = useMemo(() => {
    if (!snapshot) {
      return [] as Array<{ key: string; label: string; used: number; limit: number; suffix?: string }>;
    }
    return [
      {
        key: "requests",
        label: "Monthly requests",
        used: snapshot.usage.requests_used,
        limit: snapshot.usage.limits.requests,
      },
      {
        key: "search",
        label: "Web searches",
        used: snapshot.usage.search_requests_used,
        limit: snapshot.usage.limits.search_requests,
      },
      {
        key: "cost",
        label: "Estimated cost",
        used: Number(snapshot.usage.estimated_cost_usd || 0),
        limit: Number(snapshot.usage.limits.estimated_cost_usd || 0),
        suffix: "$",
      },
    ];
  }, [snapshot]);

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-border/60 bg-card/60 p-3 text-xs text-foreground/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]">
        <div className="flex items-center gap-2 text-zinc-300">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading AI controls...</span>
        </div>
      </div>
    );
  }

  if (!snapshot || !form) {
    return (
      <div className="rounded-2xl border border-rose-400/20 bg-rose-500/10 p-3 text-xs text-rose-200">
        <p>{errorText || "Could not load AI controls."}</p>
        <Button type="button" variant="ghost" size="sm" className="mt-2 h-8 rounded-full border border-white/10 bg-white/5" onClick={() => { void load(); }}>
          Retry
        </Button>
      </div>
    );
  }

  const presetModels = snapshot.runtime.presets;

  return (
    <div className="rounded-2xl border border-border/60 bg-card/60 p-3 text-xs text-foreground/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.02)] space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-semibold uppercase tracking-[0.08em] text-zinc-400">AI Controls</p>
          <p className="mt-1 text-[11px] text-zinc-400">Model preset + per-user budget guard</p>
        </div>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 rounded-full border border-white/10 bg-white/5" onClick={() => { void load(); }} disabled={isLoading || isSaving}>
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
        </Button>
      </div>

      <div className="rounded-xl border border-border/60 bg-background/30 p-2.5">
        <p className="mb-2 text-[10px] uppercase tracking-[0.08em] text-zinc-500">Model preset</p>
        <div className="grid grid-cols-3 gap-1.5">
          {(["fast", "balanced", "best"] as const).map((preset) => {
            const active = form.model_preset === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setForm((prev) => (prev ? { ...prev, model_preset: preset } : prev))}
                className={`rounded-lg border px-2 py-2 text-left transition-colors ${
                  active
                    ? "border-primary/50 bg-primary/10 text-primary"
                    : "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                }`}
              >
                <div className="flex items-center gap-1.5 text-[11px] font-medium">
                  <Brain className="h-3.5 w-3.5" />
                  <span>{toPresetLabel(preset)}</span>
                </div>
                <p className="mt-1 truncate text-[10px] opacity-80">{presetModels[preset] || "-"}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-border/60 bg-background/30 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-zinc-200">
            <Shield className="h-3.5 w-3.5 text-zinc-400" />
            <span className="text-[11px] font-medium">Budget guard</span>
          </div>
          <button
            type="button"
            onClick={() => setForm((prev) => (prev ? { ...prev, budget_guard_enabled: !prev.budget_guard_enabled } : prev))}
            className={`relative h-6 w-11 rounded-full border transition-colors ${
              form.budget_guard_enabled
                ? "border-primary/50 bg-primary/15"
                : "border-white/10 bg-white/5"
            }`}
            aria-pressed={form.budget_guard_enabled}
          >
            <span
              className={`absolute top-0.5 h-4.5 w-4.5 rounded-full bg-white shadow transition-all ${
                form.budget_guard_enabled ? "left-[22px]" : "left-0.5"
              }`}
            />
          </button>
        </div>
        <p className="text-[10px] text-zinc-400">When enabled, AI requests/web-search stop when monthly limits are reached.</p>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-[0.06em] text-zinc-500">Requests / month</label>
            <Input
              type="number"
              min={1}
              value={String(form.monthly_request_limit || "")}
              onChange={(event) => setForm((prev) => (prev ? { ...prev, monthly_request_limit: Math.max(1, Number(event.target.value || 1)) } : prev))}
              className="h-8 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-[0.06em] text-zinc-500">Searches / month</label>
            <Input
              type="number"
              min={1}
              value={String(form.monthly_search_limit || "")}
              onChange={(event) => setForm((prev) => (prev ? { ...prev, monthly_search_limit: Math.max(1, Number(event.target.value || 1)) } : prev))}
              className="h-8 text-xs"
            />
          </div>
          <div className="col-span-2">
            <label className="mb-1 block text-[10px] uppercase tracking-[0.06em] text-zinc-500">Estimated cost budget (USD / month)</label>
            <Input
              type="number"
              min={0.1}
              step={0.1}
              value={String(form.monthly_cost_usd_limit || "")}
              onChange={(event) => setForm((prev) => (prev ? { ...prev, monthly_cost_usd_limit: Math.max(0.1, Number(event.target.value || 0.1)) } : prev))}
              className="h-8 text-xs"
            />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border/60 bg-background/30 p-2.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-zinc-200">
            <Search className="h-3.5 w-3.5 text-zinc-400" />
            <span className="text-[11px] font-medium">Current usage ({snapshot.usage.period_key})</span>
          </div>
          {snapshot.usage.resets_at ? <span className="text-[10px] text-zinc-500">Resets {new Date(snapshot.usage.resets_at).toLocaleDateString()}</span> : null}
        </div>

        <div className="space-y-2">
          {usageRows.map((row) => {
            const pct = usagePercent(row.used, row.limit);
            const displayUsed = row.suffix ? `${Number(row.used).toFixed(2)}${row.suffix}` : String(Math.round(row.used));
            const displayLimit = row.suffix ? `${Number(row.limit).toFixed(2)}${row.suffix}` : String(Math.round(row.limit));
            return (
              <div key={row.key}>
                <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                  <span className="text-zinc-300">{row.label}</span>
                  <span className="text-zinc-400">{displayUsed} / {displayLimit}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                  <div className={`h-full rounded-full ${pct >= 90 ? "bg-rose-400/80" : pct >= 70 ? "bg-amber-300/80" : "bg-primary/80"}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2 text-[10px] text-zinc-400">
          <div className="rounded-lg border border-white/8 bg-white/5 px-2 py-1.5">Provider: {snapshot.usage.last_provider || snapshot.runtime.provider || "-"}</div>
          <div className="rounded-lg border border-white/8 bg-white/5 px-2 py-1.5">Last preset: {snapshot.usage.last_model_preset || form.model_preset}</div>
          <div className="rounded-lg border border-white/8 bg-white/5 px-2 py-1.5 col-span-2 truncate">Last model: {snapshot.usage.last_model || presetModels[form.model_preset] || "-"}</div>
        </div>
      </div>

      {errorText ? (
        <div className="rounded-xl border border-rose-400/20 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-200">{errorText}</div>
      ) : null}
      {saveText ? (
        <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-2.5 py-2 text-[11px] text-emerald-200">{saveText}</div>
      ) : null}

      <Button type="button" onClick={() => { void handleSave(); }} disabled={isSaving} className="h-9 w-full rounded-xl">
        {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
        Save AI settings
      </Button>
    </div>
  );
};

export default AiControlsPanel;
