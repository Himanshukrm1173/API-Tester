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
          size: "normal" | "compact";
          retry: "never";
          "refresh-expired": "manual";
          "timeout-callback": () => void;
          theme?: "light" | "dark" | "auto";
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
        },
      ) => string;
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
}

export function TurnstileWidget({
  siteKey,
  onToken,
  onExpire,
  onError,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const callbacks = useRef({ onToken, onExpire, onError });
  const [ready, setReady] = useState(
    () => typeof window !== "undefined" && Boolean(window.turnstile),
  );
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<"loading" | "failed" | "verified">(
    "loading",
  );

  useEffect(() => {
    callbacks.current = { onToken, onExpire, onError };
  }, [onToken, onExpire, onError]);

  useEffect(() => {
    const container = containerRef.current;
    let active = true;
    let widgetId: string | undefined;
    const fail = (expired = false) => {
      if (!active) return;
      active = false;
      callbacks.current.onToken("");
      if (expired) callbacks.current.onExpire?.();
      else callbacks.current.onError?.();
      setState("failed");
    };
    const timer = window.setTimeout(() => fail(), 45000);
    const api = window.turnstile;
    if (ready && api && container) {
      try {
        widgetId = api.render(container, {
          sitekey: siteKey,
          theme: "auto",
          size: container.clientWidth < 300 ? "compact" : "normal",
          retry: "never",
          "refresh-expired": "manual",
          callback: (token) => {
            if (!active) return;
            if (!token.trim()) return fail();
            window.clearTimeout(timer);
            callbacks.current.onToken(token);
            setState("verified");
          },
          "expired-callback": () => fail(true),
          "timeout-callback": () => fail(),
          "error-callback": () => fail(),
        });
      } catch {
        fail();
      }
    }
    return () => {
      active = false;
      window.clearTimeout(timer);
      if (widgetId) {
        try {
          api?.remove(widgetId);
        } catch {
          /* Already removed by Turnstile. */
        }
      }
    };
  }, [ready, siteKey, attempt]);

  return (
    <div className="space-y-2">
      <Script
        src={TURNSTILE_SCRIPT_URL}
        strategy="afterInteractive"
        onReady={() => setReady(true)}
        onError={() => {
          callbacks.current.onToken("");
          setState("failed");
        }}
      />
      <div
        ref={containerRef}
        data-testid="turnstile-widget"
        className="min-h-[65px]"
      />
      {state === "loading" && (
        <p role="status" className="text-sm">
          Waiting for Cloudflare verification…
        </p>
      )}
      {state === "failed" && (
        <div role="alert" className="space-y-2 text-sm">
          <p>
            Verification expired or could not load. Check your connection and
            allow challenges.cloudflare.com.
          </p>
          <button
            type="button"
            className="min-h-11 rounded-lg border px-3"
            onClick={() => {
              if (!window.turnstile) {
                window.location.reload();
                return;
              }
              callbacks.current.onToken("");
              setState("loading");
              setReady(true);
              setAttempt((n) => n + 1);
            }}
          >
            {typeof window !== "undefined" && window.turnstile
              ? "Retry verification"
              : "Reload and clear form"}
          </button>
        </div>
      )}
    </div>
  );
}
