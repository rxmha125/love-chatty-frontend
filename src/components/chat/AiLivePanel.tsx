import { BrainCircuit, Sparkles } from "lucide-react";
import { AiRealtimeStatus, AiStreamPreviewState } from "@/lib/ai";
import { cn } from "@/lib/utils";
import AiMarkdown from "@/components/chat/AiMarkdown";

interface AiLivePanelProps {
  preview: AiStreamPreviewState | null;
  status: AiRealtimeStatus | null;
}

const statusLabelByPhase: Record<string, string> = {
  thinking: "Thinking",
  streaming: "Writing",
  done: "Ready",
  error: "Error",
};

const TypingDots = () => (
  <span className="inline-flex items-center gap-1 align-middle">
    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-zinc-500/80" />
    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-zinc-500/80 [animation-delay:140ms]" />
    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-zinc-500/80 [animation-delay:280ms]" />
  </span>
);

const AiLivePanel = ({ preview, status }: AiLivePanelProps) => {
  const phase = status?.phase || (preview && !preview.done ? "streaming" : "done");
  const statusLabel = statusLabelByPhase[phase] || "Thinking";
  const modelLabel = status?.model || preview?.model || null;
  const thinkingText = String(preview?.thinking || "").trim();
  const contentText = String(preview?.content || "").trim();
  const hasStreamError = String(preview?.error || status?.error || "").trim();
  const showThinking = Boolean(thinkingText) || phase === "thinking" || phase === "streaming";
  const showTypingCursor = phase === "streaming" && !preview?.done;

  return (
    <div className="flex justify-start py-1">
      <div className="max-w-[88%] sm:max-w-[75%] space-y-1.5">
        <div className="inline-flex items-center gap-2 px-0.5 text-xs text-zinc-300">
          <div
            className={cn(
              "flex h-5 w-5 items-center justify-center rounded-full border border-white/10",
              phase === "error" ? "bg-rose-500/20 text-rose-200" : "bg-primary/20 text-primary",
            )}
          >
            {phase === "error" ? <Sparkles className="h-3 w-3" /> : <BrainCircuit className="h-3 w-3" />}
          </div>
          <span className="font-medium text-zinc-200/95">Txa 1</span>
          <span className="text-[10px] uppercase tracking-[0.08em] text-zinc-400">{statusLabel}</span>
          {modelLabel && <span className="truncate text-[10px] text-zinc-500">{modelLabel}</span>}
        </div>

        {showThinking && (
          <div className="px-0.5 pl-6 text-xs text-zinc-400">
            {thinkingText ? (
              <AiMarkdown
                content={thinkingText}
                className="text-xs text-zinc-400 [&_p]:text-xs [&_p]:leading-6 [&_code]:text-[10px]"
              />
            ) : (
              <TypingDots />
            )}
          </div>
        )}

        {contentText && (
          <div className="rounded-2xl rounded-tl-sm border border-white/10 bg-card px-4 py-3 text-card-foreground shadow-sm animate-fade-in">
            <AiMarkdown content={contentText} className="text-sm text-zinc-100" />
            {showTypingCursor && (
              <span className="ml-1 inline-block h-4 w-[2px] animate-pulse rounded-full bg-zinc-300/80 align-[-2px]" />
            )}
          </div>
        )}

        {hasStreamError && (
          <div className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-2.5 py-2 text-xs text-rose-200">
            {hasStreamError}
          </div>
        )}
      </div>
    </div>
  );
};

export default AiLivePanel;
