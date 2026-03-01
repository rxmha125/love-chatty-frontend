import React, { createContext, useContext, useEffect, useState } from "react";
import { themes, Theme } from "@/config/themes";
import { settingsApi } from "@/lib/api";
import { getSession } from "@/lib/session";

interface ThemeContextType {
  currentTheme: Theme;
  setTheme: (themeId: string) => Promise<void>;
  isLoading: boolean;
}

const fallbackTheme: Theme = themes[0] || {
  id: "default",
  name: "Default",
  background: "bg-background",
  bubbleOwn: "bg-primary text-primary-foreground",
  bubbleOther: "bg-card text-card-foreground border border-border",
  accent: "#000000",
};

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const [currentTheme, setCurrentTheme] = useState<Theme>(fallbackTheme);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const loadTheme = async () => {
      const session = getSession();
      if (!session) {
        setIsLoading(false);
        return;
      }

      try {
        const settings = await settingsApi.get();
        const foundTheme = themes.find((theme) => theme.id === settings.theme);
        if (foundTheme) {
          setCurrentTheme(foundTheme);
        }
      } catch {
        setCurrentTheme(fallbackTheme);
      } finally {
        setIsLoading(false);
      }
    };

    loadTheme();
  }, []);

  useEffect(() => {
    themes.forEach((theme) => {
      if (!theme.background) {
        return;
      }
      const match = theme.background.match(/url\(['"]?([^'"]+)['"]?\)/);
      if (match?.[1]) {
        const image = new Image();
        image.src = match[1];
      }
    });
  }, []);

  const setTheme = async (themeId: string) => {
    const nextTheme = themes.find((theme) => theme.id === themeId);
    if (!nextTheme) {
      return;
    }

    setCurrentTheme(nextTheme);

    try {
      await settingsApi.save({ theme: nextTheme.id });
    } catch {
      // Keep optimistic state and avoid hard failure in UI.
    }
  };

  return (
    <ThemeContext.Provider value={{ currentTheme, setTheme, isLoading }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};

