const ENDPOINT = String(import.meta.env.VITE_CLIENT_ERROR_ENDPOINT || "/api/telemetry/client-error").trim();
const ENABLED = String(import.meta.env.VITE_ENABLE_CLIENT_ERROR_REPORTING || "true").trim().toLowerCase() !== "false";

interface ClientErrorPayload {
  event: string;
  message: string;
  stack?: string | null;
  source?: string;
  path?: string | null;
  extra?: Record<string, unknown> | null;
}

export const reportClientError = async (payload: ClientErrorPayload) => {
  if (!ENABLED || !ENDPOINT) {
    return;
  }

  try {
    await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: payload.event || "client_error",
        message: String(payload.message || "Unknown client error").slice(0, 1000),
        stack: payload.stack ? String(payload.stack).slice(0, 4000) : null,
        source: payload.source || "web",
        path: typeof window !== "undefined" ? window.location.pathname : payload.path || null,
        extra: payload.extra || null,
      }),
      keepalive: true,
    });
  } catch {
    // Ignore telemetry transport failures.
  }
};
