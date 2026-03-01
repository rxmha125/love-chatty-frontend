import { io, Socket } from "socket.io-client";

let socket: Socket | null = null;
let activeUserUuid = "";

const normalizeUrlOrigin = (value: string) => {
  try {
    return new URL(value, window.location.origin).origin;
  } catch {
    return window.location.origin;
  }
};

const resolveSocketUrl = () => {
  const configured = String(import.meta.env.VITE_SOCKET_URL || "").trim();
  const fallback = window.location.origin;
  const candidate = normalizeUrlOrigin(configured || fallback);

  // In local dev we prefer direct backend socket server over frontend proxy.
  // This avoids ws proxy edge cases that can drop `ai:*` realtime events.
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase();
    const isLocalhost = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
    if (isLocalhost && parsed.port === "8080") {
      return `${parsed.protocol}//${parsed.hostname}:3001`;
    }
    return parsed.origin;
  } catch {
    return fallback;
  }
};

const SOCKET_URL = resolveSocketUrl();

export const connectSocket = (token: string, userUuid: string) => {
  if (socket && socket.connected && activeUserUuid === userUuid) {
    return socket;
  }

  if (socket) {
    socket.disconnect();
    socket = null;
  }

  socket = io(SOCKET_URL, {
    path: "/socket.io",
    transports: ["polling", "websocket"],
    withCredentials: true,
    timeout: 15000,
    reconnection: true,
    reconnectionAttempts: 12,
    reconnectionDelay: 600,
    auth: {
      token,
      userUuid,
    },
  });

  activeUserUuid = userUuid;
  return socket;
};

export const getSocket = () => socket;

export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
    activeUserUuid = "";
  }
};
