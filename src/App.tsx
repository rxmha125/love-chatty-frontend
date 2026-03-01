import { useEffect, useState } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import Index from "./pages/Index";
import Login from "./pages/Login";
import Chat from "./pages/Chat";
import NotFound from "./pages/NotFound";
import { PresenceProvider } from "./contexts/PresenceContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import RealtimeHub from "@/components/realtime/RealtimeHub";
import SocketStatusBanner from "@/components/realtime/SocketStatusBanner";

const queryClient = new QueryClient();

const isDesktopViewport = () => {
  if (typeof window === "undefined" || !window.matchMedia) {
    return false;
  }
  return window.matchMedia("(min-width: 1024px)").matches;
};

const App = () => {
  const [isBlackoutEnabled, setIsBlackoutEnabled] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isDesktopViewport()) {
        return;
      }

      const key = String(event.key || "").toLowerCase();
      const isCtrlK = event.ctrlKey && !event.metaKey && key === "k";
      const isEscape = key === "escape";
      if (!isCtrlK && !isEscape) {
        return;
      }

      event.preventDefault();
      setIsBlackoutEnabled((previous) => !previous);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <PresenceProvider>
          <TooltipProvider>
            <Toaster />
            <Sonner />
            <BrowserRouter>
              <SocketStatusBanner />
              <RealtimeHub />
              <Routes>
                <Route path="/" element={<Index />} />
                <Route path="/login" element={<Login />} />
                <Route path="/dashboard" element={<Navigate to="/chat/profile" replace />} />
                <Route path="/chat/:userId" element={<Chat />} />
                {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                <Route path="*" element={<NotFound />} />
              </Routes>
            </BrowserRouter>
            {isBlackoutEnabled && <div className="fixed inset-0 z-[9999] bg-black" aria-hidden="true" />}
          </TooltipProvider>
        </PresenceProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
};

export default App;

