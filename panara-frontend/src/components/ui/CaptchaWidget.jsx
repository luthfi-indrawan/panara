import React, { useEffect, useRef } from "react";
import { ShieldCheck } from "lucide-react";
import { CAPTCHA_SITE_KEY } from "@/lib/constants";

/**
 * Modular Cloudflare Turnstile wrapper.
 * Menampilkan pesan konfigurasi ramah apabila VITE_CAPTCHA_SITE_KEY belum diisi.
 */
export function CaptchaWidget({ onVerify, onExpire }) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);

  useEffect(() => {
    if (!CAPTCHA_SITE_KEY || !containerRef.current) return;

    const renderWidget = () => {
      if (!window.turnstile || !containerRef.current) return;
      if (widgetIdRef.current !== null) return;
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: CAPTCHA_SITE_KEY,
        theme: "light",
        callback: (token) => onVerify?.(token),
        "expired-callback": () => onExpire?.(),
      });
    };

    if (window.turnstile) {
      renderWidget();
    } else {
      const existing = document.getElementById("cf-turnstile-script");
      if (!existing) {
        const script = document.createElement("script");
        script.id = "cf-turnstile-script";
        script.src =
          "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.onload = renderWidget;
        document.head.appendChild(script);
      } else {
        existing.addEventListener("load", renderWidget);
      }
    }

    return () => {
      if (window.turnstile && widgetIdRef.current !== null) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
        widgetIdRef.current = null;
      }
    };
  }, [onVerify, onExpire]);

  if (!CAPTCHA_SITE_KEY) {
    return (
      <div className="flex items-start gap-2.5 p-3 bg-surface-subtle border border-hairline rounded-[2px] text-xs text-ink-secondary">
        <ShieldCheck className="w-4 h-4 text-gold shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold text-ink-primary">
            Verifikasi Anti-Bot (Turnstile):
          </span>{" "}
          Isi <code className="font-mono">VITE_CAPTCHA_SITE_KEY</code> pada file{" "}
          <code className="font-mono">.env</code> untuk mengaktifkan widget
          Cloudflare Turnstile di lingkungan produksi.
        </div>
      </div>
    );
  }

  return <div ref={containerRef} className="min-h-[65px]" />;
}
