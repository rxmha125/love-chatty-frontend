import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Phone, PhoneOff, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { connectSocket, getSocket } from "@/lib/socket";
import { ensureNotificationsReady } from "@/lib/notifications";
import { getSession } from "@/lib/session";

interface IncomingCallEvent {
  callId: string;
  mode: "audio" | "video";
  fromUserUuid: string;
  toUserUuid?: string;
  fromDisplayName?: string;
  fromProfilePictureUrl?: string | null;
  createdAt?: string;
}

const toIncomingCallEvent = (payload: unknown): IncomingCallEvent | null => {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const source = payload as Record<string, unknown>;
  const callId = String(source.callId || source.call_id || "").trim();
  const fromUserUuid = String(source.fromUserUuid || source.from_user_uuid || "").trim();
  const mode = source.mode === "video" ? "video" : "audio";
  if (!callId || !fromUserUuid) {
    return null;
  }

  return {
    callId,
    fromUserUuid,
    mode,
    toUserUuid: String(source.toUserUuid || source.to_user_uuid || "").trim() || undefined,
    fromDisplayName: String(source.fromDisplayName || source.from_display_name || "").trim() || undefined,
    fromProfilePictureUrl:
      String(source.fromProfilePictureUrl || source.from_profile_picture_url || "").trim() || null,
    createdAt: String(source.createdAt || source.created_at || "").trim() || undefined,
  };
};

const RealtimeHub = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [incomingCall, setIncomingCall] = useState<IncomingCallEvent | null>(null);
  const [authNonce, setAuthNonce] = useState(0);
  const ringtoneTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringtoneAudioContextRef = useRef<AudioContext | null>(null);

  const ensureSocket = () => {
    const existing = getSocket();
    if (existing) {
      return existing;
    }
    const session = getSession();
    if (!session?.token || !session.user?.uuid) {
      return null;
    }
    return connectSocket(session.token, session.user.uuid);
  };

  const stopRingtone = useCallback(() => {
    if (ringtoneTimerRef.current) {
      clearInterval(ringtoneTimerRef.current);
      ringtoneTimerRef.current = null;
    }

    if (ringtoneAudioContextRef.current) {
      ringtoneAudioContextRef.current.close().catch(() => {});
      ringtoneAudioContextRef.current = null;
    }
  }, []);

  const startRingtone = useCallback(() => {
    if (typeof window === "undefined") {
      return;
    }

    const AudioCtx =
      window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return;
    }

    stopRingtone();

    try {
      const context = new AudioCtx();
      ringtoneAudioContextRef.current = context;

      const playBurst = () => {
        if (context.state === "suspended") {
          context.resume().catch(() => {});
        }

        const startAt = context.currentTime;
        [880, 740].forEach((frequency, index) => {
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.type = "sine";
          oscillator.frequency.value = frequency;

          const noteStart = startAt + index * 0.24;
          const noteEnd = noteStart + 0.18;
          gain.gain.setValueAtTime(0.0001, noteStart);
          gain.gain.exponentialRampToValueAtTime(0.08, noteStart + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, noteEnd);

          oscillator.connect(gain);
          gain.connect(context.destination);
          oscillator.start(noteStart);
          oscillator.stop(noteEnd + 0.01);
        });
      };

      playBurst();
      ringtoneTimerRef.current = setInterval(playBurst, 2200);
    } catch {
      stopRingtone();
    }
  }, [stopRingtone]);

  useEffect(() => {
    const handleAuthChange = () => {
      setAuthNonce((previous) => previous + 1);
    };
    window.addEventListener("auth-change", handleAuthChange);
    return () => {
      window.removeEventListener("auth-change", handleAuthChange);
    };
  }, []);

  useEffect(() => {
    const session = getSession();
    if (!session?.token || !session.user?.uuid) {
      setIncomingCall(null);
      return;
    }

    ensureNotificationsReady();
    const socket = ensureSocket();
    if (!socket) {
      return;
    }

    const handleIncomingCall = (payload: unknown) => {
      const incoming = toIncomingCallEvent(payload);
      if (!incoming) {
        return;
      }
      setIncomingCall(incoming);
    };

    const handleCallEnded = (payload: unknown) => {
      if (!payload || typeof payload !== "object") {
        return;
      }
      const source = payload as Record<string, unknown>;
      const callId = String(source.callId || source.call_id || "").trim();
      if (!callId) {
        return;
      }
      setIncomingCall((previous) => (previous?.callId === callId ? null : previous));
    };

    socket.on("call:incoming", handleIncomingCall);
    socket.on("call:declined", handleCallEnded);
    socket.on("call:ended", handleCallEnded);

    return () => {
      socket.off("call:incoming", handleIncomingCall);
      socket.off("call:declined", handleCallEnded);
      socket.off("call:ended", handleCallEnded);
    };
  }, [authNonce]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const callId = params.get("incomingCallId");
    const fromUserUuid = params.get("fromUserUuid");
    if (!callId || !fromUserUuid) {
      return;
    }

    const mode = params.get("mode") === "video" ? "video" : "audio";
    setIncomingCall((previous) => {
      if (previous?.callId === callId) {
        return previous;
      }
      return {
        callId,
        mode,
        fromUserUuid,
      };
    });
  }, [location.search]);

  useEffect(() => {
    if (incomingCall) {
      startRingtone();
      return;
    }
    stopRingtone();
  }, [incomingCall, startRingtone, stopRingtone]);

  useEffect(() => {
    const handleDismissOverlay = (event: Event) => {
      const customEvent = event as CustomEvent<{ callId?: string }>;
      const callId = String(customEvent.detail?.callId || "").trim();
      if (!callId) {
        return;
      }
      setIncomingCall((previous) => (previous?.callId === callId ? null : previous));
    };

    window.addEventListener("call-overlay-dismiss", handleDismissOverlay);
    return () => {
      window.removeEventListener("call-overlay-dismiss", handleDismissOverlay);
    };
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) {
      return;
    }

    const handleWorkerMessage = (event: MessageEvent) => {
      const message = event.data || {};
      if (message.type !== "notification:click") {
        return;
      }

      const incoming = toIncomingCallEvent(message.data);
      if (!incoming) {
        return;
      }

      if (message.action === "decline") {
        const socket = ensureSocket();
        socket?.emit("call:decline", {
          callId: incoming.callId,
          toUserUuid: incoming.fromUserUuid,
          reason: "declined",
        });
        return;
      }

      if (message.action === "accept") {
        const socket = ensureSocket();
        socket?.emit("call:accept", {
          callId: incoming.callId,
          toUserUuid: incoming.fromUserUuid,
        });
        navigate(`/chat/${incoming.fromUserUuid}`, {
          state: {
            autoAcceptCall: true,
            incomingCall: incoming,
          },
        });
        return;
      }

      setIncomingCall(incoming);
    };

    navigator.serviceWorker.addEventListener("message", handleWorkerMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", handleWorkerMessage);
      stopRingtone();
    };
  }, [navigate, stopRingtone]);

  useEffect(() => {
    return () => {
      stopRingtone();
    };
  }, [stopRingtone]);

  const callLabel = useMemo(() => {
    if (!incomingCall) {
      return "";
    }
    return incomingCall.mode === "video" ? "Video call" : "Voice call";
  }, [incomingCall]);

  const handleAcceptCall = () => {
    if (!incomingCall) {
      return;
    }
    const socket = ensureSocket();
    socket?.emit("call:accept", {
      callId: incomingCall.callId,
      toUserUuid: incomingCall.fromUserUuid,
    });
    navigate(`/chat/${incomingCall.fromUserUuid}`, {
      state: {
        autoAcceptCall: true,
        incomingCall,
      },
    });
    stopRingtone();
    setIncomingCall(null);
  };

  const handleDeclineCall = () => {
    if (!incomingCall) {
      return;
    }
    const socket = ensureSocket();
    socket?.emit("call:decline", {
      callId: incomingCall.callId,
      toUserUuid: incomingCall.fromUserUuid,
      reason: "declined",
    });
    stopRingtone();
    setIncomingCall(null);
  };

  if (!incomingCall) {
    return null;
  }

  return (
    <div className="fixed left-2 right-2 top-[calc(0.5rem+var(--safe-area-top))] z-[120] mx-auto w-auto max-w-[360px] overflow-hidden rounded-3xl border border-white/20 bg-zinc-900/75 p-3 sm:left-auto sm:right-4 sm:top-[calc(1rem+var(--safe-area-top))] sm:w-[340px] sm:max-w-[calc(100vw-2rem)] sm:p-4 shadow-2xl backdrop-blur-2xl animate-slide-up">
      <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-primary/30 blur-3xl" />
      <div className="pointer-events-none absolute -left-10 -bottom-10 h-32 w-32 rounded-full bg-cyan-400/20 blur-3xl" />

      <div className="relative flex items-center gap-3">
        {incomingCall.fromProfilePictureUrl ? (
          <div className="relative">
            <span className="absolute inset-0 rounded-full border border-emerald-400/50 animate-ping" />
            <img
              src={incomingCall.fromProfilePictureUrl}
              alt={incomingCall.fromDisplayName || "Incoming call"}
              className="relative h-12 w-12 rounded-full border border-white/20 object-cover"
            />
          </div>
        ) : (
          <div className="relative flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-zinc-100">
            <span className="absolute inset-0 rounded-full border border-emerald-400/50 animate-ping" />
            {incomingCall.mode === "video" ? <Video className="h-5 w-5" /> : <Phone className="h-5 w-5" />}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-zinc-100">
            {incomingCall.fromDisplayName || "Incoming call"}
          </p>
          <p className="text-xs text-zinc-300">{callLabel}</p>
          <p className="mt-0.5 text-[11px] text-zinc-400">LoveChatty incoming call</p>
        </div>
      </div>

      <div className="relative mt-4 flex items-center gap-2">
        <Button
          type="button"
          onClick={handleDeclineCall}
          className="h-11 flex-1 rounded-xl bg-red-500/90 text-white hover:bg-red-500"
        >
          <PhoneOff className="mr-2 h-4 w-4" />
          Decline
        </Button>
        <Button
          type="button"
          onClick={handleAcceptCall}
          className="h-11 flex-1 rounded-xl bg-emerald-500/90 text-white hover:bg-emerald-500"
        >
          <Phone className="mr-2 h-4 w-4" />
          Accept
        </Button>
      </div>
    </div>
  );
};

export default RealtimeHub;
