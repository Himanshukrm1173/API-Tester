"use client";

import { useEffect, useRef, useState } from "react";
import Script from "next/script";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          theme?: "light" | "dark" | "auto";
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        },
      ) => string;
      reset: (widgetId: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

export const TURNSTILE_SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export const TURNSTILE_VERIFY_PROMPT =
  "Complete the Cloudflare verification above to continue.";

export function isTurnstileSubmitBlocked(
  turnstileSiteKey: string | null | undefined,
  captchaToken: string,
): boolean {
  return Boolean(turnstileSiteKey?.trim()) && captchaToken.trim().length === 0;
}

export interface TurnstileWidgetProps {
  siteKey: string;
  onToken: (token: string) => void;
  onExpire?: () => void;
  onError?: () => void;
  resetKey?: number;
}

export function TurnstileWidget({
  siteKey,
  onToken,
  onExpire,
  onError,
  resetKey = 0,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbacksRef = useRef({ onToken, onExpire, onError });
  const [scriptReady, setScriptReady] = useState(
    () => typeof window !== "undefined" && Boolean(window.turnstile),
  );
  const [widgetLoadError, setWidgetLoadError] = useState(false);

  useEffect(() => {
    callbacksRef.current = { onToken, onExpire, onError };
  }, [onToken, onExpire, onError]);

  useEffect(() => {
    if (!scriptReady || !containerRef.current || !window.turnstile) {
      return;
    }

    if (widgetIdRef.current) {
      try {
        window.turnstile.remove(widgetIdRef.current);
      } catch {
        // Ignore cleanup errors if already removed
      }
      widgetIdRef.current = null;
    }

    const widgetId = window.turnstile.render(containerRef.current, {
      sitekey: siteKey,
      theme: "auto",
      callback: (token: string) => {
        setWidgetLoadError(false);
        callbacksRef.current.onToken(token);
      },
      "expired-callback": () => {
        callbacksRef.current.onToken("");
        callbacksRef.current.onExpire?.();
      },
      "error-callback": () => {
        setWidgetLoadError(true);
        callbacksRef.current.onToken("");
        callbacksRef.current.onError?.();
      },
    });
    widgetIdRef.current = widgetId;

    return () => {
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore cleanup errors on unmount
        }
        widgetIdRef.current = null;
      }
    };
  }, [scriptReady, siteKey]);

  useEffect(() => {
    if (resetKey > 0 && widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset errors if widget unmounted
      }
    }
  }, [resetKey]);

  return (
    <div className="space-y-2">
      <Script
        src={TURNSTILE_SCRIPT_URL}
        strategy="afterInteractive"
        onLoad={() => setScriptReady(true)}
        onError={() => {
          setWidgetLoadError(true);
          callbacksRef.current.onToken("");
          callbacksRef.current.onError?.();
        }}
      />
      <div
        ref={containerRef}
        data-testid="turnstile-widget"
        className="min-h-[65px]"
      />
      {widgetLoadError && (
        <p role="alert" className="text-xs text-destructive">
          Cloudflare Turnstile failed to load or verify. Please refresh or check
          browser extensions blocking challenges.cloudflare.com.
        </p>
      )}
    </div>
  );
}
