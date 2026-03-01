import { useCallback, useState } from "react";
import { AiRealtimeMetrics, AiRealtimeStatus, AiStreamPreviewState } from "@/lib/ai";

export const useAiRealtimeState = () => {
  const [aiStreamPreview, setAiStreamPreview] = useState<AiStreamPreviewState | null>(null);
  const [aiRealtimeStatus, setAiRealtimeStatus] = useState<AiRealtimeStatus | null>(null);
  const [aiRealtimeMetrics, setAiRealtimeMetrics] = useState<AiRealtimeMetrics | null>(null);

  const resetAiRealtime = useCallback(() => {
    setAiStreamPreview(null);
    setAiRealtimeStatus(null);
    setAiRealtimeMetrics(null);
  }, []);

  return {
    aiStreamPreview,
    setAiStreamPreview,
    aiRealtimeStatus,
    setAiRealtimeStatus,
    aiRealtimeMetrics,
    setAiRealtimeMetrics,
    resetAiRealtime,
  };
};
