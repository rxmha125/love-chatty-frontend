import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import { connectSocket, disconnectSocket, getSocket } from "@/lib/socket";
import { getSession } from "@/lib/session";

type SocketConnectionState = "offline" | "connecting" | "connected" | "reconnecting";

interface PresenceContextType {
  onlineUserIds: Set<string>;
  socketConnectionState: SocketConnectionState;
  socketConnectionLabel: string;
  socketErrorMessage: string | null;
}

const PresenceContext = createContext<PresenceContextType | undefined>(undefined);

const getSocketConnectionLabel = (state: SocketConnectionState) => {
  if (state === "connected") {
    return "Connected";
  }
  if (state === "connecting") {
    return "Connecting...";
  }
  if (state === "reconnecting") {
    return "Reconnecting...";
  }
  return "Offline";
};

export const PresenceProvider = ({ children }: { children: ReactNode }) => {
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [socketConnectionState, setSocketConnectionState] = useState<SocketConnectionState>("offline");
  const [socketErrorMessage, setSocketErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    let socketCleanup: (() => void) | undefined;
    let browserCleanup: (() => void) | undefined;

    const connect = () => {
      const session = getSession();
      if (!session?.token || !session?.user?.uuid) {
        setOnlineUserIds(new Set());
        setSocketConnectionState("offline");
        setSocketErrorMessage(null);
        disconnectSocket();
        socketCleanup = undefined;
        return;
      }

      if (typeof window !== "undefined" && window.navigator && window.navigator.onLine === false) {
        setSocketConnectionState("offline");
      } else {
        setSocketConnectionState("connecting");
      }
      setSocketErrorMessage(null);

      const socket = connectSocket(session.token, session.user.uuid);
      const manager = socket.io;

      const handlePresenceUpdate = (userIds: string[]) => {
        if (!mounted) {
          return;
        }
        setOnlineUserIds(new Set(userIds || []));
      };

      const handleConnect = () => {
        if (!mounted) {
          return;
        }
        setSocketConnectionState("connected");
        setSocketErrorMessage(null);
      };

      const handleDisconnect = (reason?: string) => {
        if (!mounted) {
          return;
        }
        setOnlineUserIds(new Set());
        const offline = typeof navigator !== "undefined" && navigator.onLine === false;
        setSocketConnectionState(offline ? "offline" : "reconnecting");
        if (reason && reason !== "io client disconnect") {
          setSocketErrorMessage(reason);
        }
      };

      const handleConnectError = (error: Error) => {
        if (!mounted) {
          return;
        }
        const offline = typeof navigator !== "undefined" && navigator.onLine === false;
        setSocketConnectionState(offline ? "offline" : "reconnecting");
        setSocketErrorMessage(error?.message || "Socket connection error");
      };

      const handleReconnectAttempt = () => {
        if (!mounted) {
          return;
        }
        setSocketConnectionState("reconnecting");
      };

      const handleReconnect = () => {
        if (!mounted) {
          return;
        }
        setSocketConnectionState("connected");
        setSocketErrorMessage(null);
      };

      const handleReconnectFailed = () => {
        if (!mounted) {
          return;
        }
        setSocketConnectionState("offline");
      };

      const handleOnline = () => {
        if (!mounted) {
          return;
        }
        setSocketConnectionState((previous) =>
          previous === "connected" ? "connected" : "reconnecting",
        );
        setSocketErrorMessage(null);
      };

      const handleOffline = () => {
        if (!mounted) {
          return;
        }
        setOnlineUserIds(new Set());
        setSocketConnectionState("offline");
      };

      socket.on("presence:update", handlePresenceUpdate);
      socket.on("connect", handleConnect);
      socket.on("disconnect", handleDisconnect);
      socket.on("connect_error", handleConnectError);
      manager.on("reconnect_attempt", handleReconnectAttempt);
      manager.on("reconnect", handleReconnect);
      manager.on("reconnect_failed", handleReconnectFailed);
      manager.on("reconnect_error", handleConnectError);

      if (typeof window !== "undefined") {
        window.addEventListener("online", handleOnline);
        window.addEventListener("offline", handleOffline);
        browserCleanup = () => {
          window.removeEventListener("online", handleOnline);
          window.removeEventListener("offline", handleOffline);
        };
      }

      socketCleanup = () => {
        socket.off("presence:update", handlePresenceUpdate);
        socket.off("connect", handleConnect);
        socket.off("disconnect", handleDisconnect);
        socket.off("connect_error", handleConnectError);
        manager.off("reconnect_attempt", handleReconnectAttempt);
        manager.off("reconnect", handleReconnect);
        manager.off("reconnect_failed", handleReconnectFailed);
        manager.off("reconnect_error", handleConnectError);
      };
    };

    connect();

    const handleAuthChange = () => {
      if (socketCleanup) {
        socketCleanup();
        socketCleanup = undefined;
      }
      if (browserCleanup) {
        browserCleanup();
        browserCleanup = undefined;
      }
      connect();
    };

    window.addEventListener("auth-change", handleAuthChange);
    return () => {
      mounted = false;
      window.removeEventListener("auth-change", handleAuthChange);
      if (socketCleanup) {
        socketCleanup();
      }
      if (browserCleanup) {
        browserCleanup();
      }
      const socket = getSocket();
      if (!getSession() && socket) {
        disconnectSocket();
      }
    };
  }, []);

  const value = useMemo(
    () => ({
      onlineUserIds,
      socketConnectionState,
      socketConnectionLabel: getSocketConnectionLabel(socketConnectionState),
      socketErrorMessage,
    }),
    [onlineUserIds, socketConnectionState, socketErrorMessage],
  );

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
};

export const usePresence = () => {
  const context = useContext(PresenceContext);
  if (context === undefined) {
    throw new Error("usePresence must be used within a PresenceProvider");
  }
  return context;
};
