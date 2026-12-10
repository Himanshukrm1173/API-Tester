"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

export const THEME_STORAGE_KEY = "api-tester-theme";
const THEME_CHANGE_EVENT = "api-tester-theme-change";
export type ThemeMode = "system" | "light" | "dark";

export function normalizeThemeMode(raw: string | null | undefined): ThemeMode {
  return raw === "light" || raw === "dark" || raw === "system"
    ? raw
    : "system";
}

export function resolveThemeIsDark(
  mode: ThemeMode,
  prefersDark: boolean,
): boolean {
  return mode === "dark" || (mode === "system" && prefersDark);
}

export function getNextThemeMode(current: ThemeMode): ThemeMode {
  if (current === "system") return "light";
  if (current === "light") return "dark";
  return "system";
}

export function applyThemeToDocument(
  mode: ThemeMode,
  root: HTMLElement | null = typeof document !== "undefined"
    ? document.documentElement
    : null,
  prefersDark: boolean = typeof window !== "undefined" && window.matchMedia
    ? window.matchMedia("(prefers-color-scheme: dark)").matches
    : false,
): boolean {
  const isDark = resolveThemeIsDark(mode, prefersDark);
  if (root) {
    root.classList.toggle("dark", isDark);
    root.style.colorScheme = isDark ? "dark" : "light";
  }
  return isDark;
}

function subscribeTheme(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const media = window.matchMedia
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;
  window.addEventListener(THEME_CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);
  media?.addEventListener("change", callback);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
    media?.removeEventListener("change", callback);
  };
}

function getClientThemeSnapshot(): ThemeMode {
  try {
    return normalizeThemeMode(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "system";
  }
}

function getServerThemeSnapshot(): ThemeMode {
  return "system";
}

function subscribeHydrated(): () => void {
  return () => {};
}

export function ThemeToggle() {
  const hydrated = useSyncExternalStore(
    subscribeHydrated,
    () => true,
    () => false,
  );
  const mode = useSyncExternalStore(
    subscribeTheme,
    getClientThemeSnapshot,
    getServerThemeSnapshot,
  );

  useEffect(() => {
    if (!hydrated) return;
    applyThemeToDocument(mode);
  }, [hydrated, mode]);

  const handleCycle = () => {
    const next = getNextThemeMode(mode);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
    applyThemeToDocument(next);
    window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  };

  const label = !hydrated
    ? "Theme: System"
    : mode === "light"
      ? "Theme: Light"
      : mode === "dark"
        ? "Theme: Dark"
        : "Theme: System";

  return (
    <button
      type="button"
      onClick={handleCycle}
      aria-label={`${label}. Click to switch theme mode.`}
      title={`${label} (click to cycle System / Light / Dark)`}
      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {!hydrated || mode === "system" ? (
        <Monitor aria-hidden="true" className="size-3.5 text-muted-foreground" />
      ) : mode === "light" ? (
        <Sun aria-hidden="true" className="size-3.5 text-amber-500" />
      ) : (
        <Moon aria-hidden="true" className="size-3.5 text-sky-400" />
      )}
      <span className="hidden sm:inline">
        {!hydrated
          ? "Theme"
          : mode === "system"
            ? "System"
            : mode === "light"
              ? "Light"
              : "Dark"}
      </span>
    </button>
  );
}
