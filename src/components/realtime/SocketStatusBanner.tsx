import { usePresence } from "@/contexts/PresenceContext";
import { getSession } from "@/lib/session";

const SocketStatusBanner = () => {
  const { socketConnectionState, socketConnectionLabel, socketErrorMessage } = usePresence();
  const session = getSession();
  const hasSession = Boolean(session?.token && session?.user?.uuid);

  if (!hasSession || socketConnectionState === "connected") {
    return null;
  }

  const dotClass =
    socketConnectionState === "offline"
      ? "bg-rose-400"
      : socketConnectionState === "reconnecting"
        ? "bg-amber-400 animate-pulse"
        : "bg-blue-400 animate-pulse";

  return (
    <div className="fixed left-2 right-2 top-[calc(0.5rem+var(--safe-area-top))] z-[118] w-auto sm:left-4 sm:right-auto sm:top-[calc(1rem+var(--safe-area-top))] sm:w-[360px] sm:max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-white/15 bg-zinc-900/75 px-3 py-2.5 shadow-2xl backdrop-blur-2xl animate-slide-up">
      <div className="flex items-center gap-2">
        <span className={`h-2.5 w-2.5 rounded-full ${dotClass}`} />
        <p className="text-xs font-medium text-zinc-100">{socketConnectionLabel}</p>
        <p className="min-w-0 flex-1 truncate text-[11px] text-zinc-400">
          {socketErrorMessage || "Realtime chat updates may be delayed."}
        </p>
      </div>
    </div>
  );
};

export default SocketStatusBanner;
