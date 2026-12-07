"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "@/providers/locale-provider";

/**
 * Cloudflare Turnstile CAPTCHA for the public forms (mokal-backend#519).
 *
 * The site key is public by design. The secret key lives only in mokal-backend
 * and must never be added to this repo.
 *
 * When NEXT_PUBLIC_CAPTCHA_SITE_KEY is not set (e.g. local development against a
 * backend with verification turned off), no widget is rendered, submit buttons
 * are not blocked and no header is sent.
 */
export const CAPTCHA_SITE_KEY = process.env.NEXT_PUBLIC_CAPTCHA_SITE_KEY ?? "";
export const CAPTCHA_ENABLED = CAPTCHA_SITE_KEY !== "";
export const CAPTCHA_HEADER = "X-Captcha-Token";

const SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
// Turnstile's "flexible" size needs at least 300px; below that use "compact".
const MIN_FLEXIBLE_WIDTH = 300;

type TurnstileOptions = {
  sitekey: string;
  size?: "normal" | "flexible" | "compact";
  theme?: "light" | "dark" | "auto";
  language?: string;
  "refresh-expired"?: "auto" | "manual" | "never";
  callback?: (token: string) => void;
  "expired-callback"?: () => void;
  "error-callback"?: (code: string) => void;
};

type Turnstile = {
  render: (container: HTMLElement, options: TurnstileOptions) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let turnstileLoader: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!turnstileLoader) {
    turnstileLoader = new Promise<Turnstile>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onload = () =>
        window.turnstile
          ? resolve(window.turnstile)
          : reject(new Error("Turnstile script loaded without an API"));
      script.onerror = () => {
        // Allow a later mount to try again (e.g. after a flaky network).
        turnstileLoader = null;
        script.remove();
        reject(new Error("Failed to load the Turnstile script"));
      };
      document.head.appendChild(script);
    });
  }
  return turnstileLoader;
}

type CaptchaWidgetProps = {
  onToken: (token: string | null) => void;
  resetKey: number;
};

/**
 * Holds the CAPTCHA state for one form.
 *
 * - `isReady`: true once a token is available (always true when CAPTCHA is off).
 *   Use it to disable the submit button.
 * - `headers()`: request headers carrying the current token. Call it inside the
 *   mutation function so it reads the token at send time.
 * - `reset()`: tokens are single-use, so call it after every submission
 *   (e.g. from `onSettled`) to get a fresh one.
 * - `widgetProps`: spread onto `<BaseCaptcha />`.
 */
export function useCaptcha() {
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const tokenRef = useRef<string | null>(null);

  const onToken = useCallback((value: string | null) => {
    tokenRef.current = value;
    setToken(value);
  }, []);

  const reset = useCallback(() => {
    onToken(null);
    setResetKey((key) => key + 1);
  }, [onToken]);

  const headers = useCallback((): Record<string, string> => {
    return tokenRef.current ? { [CAPTCHA_HEADER]: tokenRef.current } : {};
  }, []);

  const widgetProps: CaptchaWidgetProps = { onToken, resetKey };

  return {
    isReady: !CAPTCHA_ENABLED || token !== null,
    headers,
    reset,
    widgetProps,
  };
}

export default function BaseCaptcha({
  onToken,
  resetKey,
  className = "",
}: CaptchaWidgetProps & { className?: string }) {
  const lang = useLocale();
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!CAPTCHA_ENABLED) return;
    let cancelled = false;

    loadTurnstile()
      .then((turnstile) => {
        const container = containerRef.current;
        if (cancelled || !container) return;
        setLoadFailed(false);
        widgetIdRef.current = turnstile.render(container, {
          sitekey: CAPTCHA_SITE_KEY,
          size:
            container.clientWidth < MIN_FLEXIBLE_WIDTH ? "compact" : "flexible",
          theme: "light",
          language: lang === "fr" ? "fr" : "en",
          "refresh-expired": "auto",
          callback: (token) => onTokenRef.current(token),
          "expired-callback": () => onTokenRef.current(null),
          "error-callback": () => onTokenRef.current(null),
        });
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });

    return () => {
      cancelled = true;
      const widgetId = widgetIdRef.current;
      widgetIdRef.current = null;
      onTokenRef.current(null);
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [lang]);

  useEffect(() => {
    if (resetKey === 0) return;
    const widgetId = widgetIdRef.current;
    if (widgetId) window.turnstile?.reset(widgetId);
  }, [resetKey]);

  if (!CAPTCHA_ENABLED) return null;

  return (
    <div className={`w-full max-w-full ${className}`}>
      <div ref={containerRef} className="w-full" />
      {loadFailed && (
        <p className="text-sm text-danger mt-2">
          The verification check could not load. Please refresh the page or
          disable any content blocker, then try again.
        </p>
      )}
    </div>
  );
}
