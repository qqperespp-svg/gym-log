"use client";

import { useEffect } from "react";

export type Theme = "dark" | "light";
export type Accent =
  | "lime"
  | "sky"
  | "violet"
  | "rose"
  | "amber"
  | "emerald"
  | "cyan"
  | "fuchsia"
  | "orange"
  | "teal"
  | "indigo"
  | "gold";

const KEY = "gymrat:theme";
const SERVER_KEY = "gymrat:theme-server";

function paint(theme: Theme, accent: Accent) {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.setAttribute("data-accent", accent);
}

/** Nakłada motyw i kolor akcentu na <html>.
 *  Zapis z Ustawień (serwer) wygrywa, gdy się zmieni.
 *  Lokalny przełącznik działa od razu, dopóki nie zapiszesz w Ustawieniach. */
export function ThemeProvider({ theme, accent }: { theme: Theme; accent: Accent }) {
  useEffect(() => {
    const serverSnap = JSON.stringify({ theme, accent });
    let t: Theme = theme;
    let a: Accent = accent;
    try {
      const lastServer = localStorage.getItem(SERVER_KEY);
      if (lastServer !== serverSnap) {
        localStorage.setItem(SERVER_KEY, serverSnap);
        localStorage.setItem(KEY, serverSnap);
      } else {
        const raw = localStorage.getItem(KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { theme?: Theme; accent?: Accent };
          if (parsed.theme === "light" || parsed.theme === "dark") t = parsed.theme;
          if (parsed.accent) a = parsed.accent;
        }
      }
    } catch {
      // ignoruj
    }
    paint(t, a);
  }, [theme, accent]);
  return null;
}

/** Zapisuje motyw w localStorage i natychmiast nakłada na <html>. */
export function applyTheme(theme: Theme, accent: Accent) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ theme, accent }));
  } catch {
    // ignoruj
  }
  paint(theme, accent);
}
