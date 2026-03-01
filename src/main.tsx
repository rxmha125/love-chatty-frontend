import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import ErrorBoundary from "./components/ErrorBoundary.tsx";
import { reportClientError } from "@/lib/error-reporting";

if (typeof window !== "undefined") {
  window.addEventListener("error", (event) => {
    void reportClientError({
      event: "window_error",
      message: event.message || "Unhandled window error",
      stack: event.error instanceof Error ? event.error.stack || null : null,
      extra: {
        filename: event.filename || "",
        lineno: event.lineno || 0,
        colno: event.colno || 0,
      },
    });
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    const message =
      reason instanceof Error
        ? reason.message
        : typeof reason === "string"
          ? reason
          : "Unhandled promise rejection";

    void reportClientError({
      event: "unhandled_rejection",
      message,
      stack: reason instanceof Error ? reason.stack || null : null,
    });
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
