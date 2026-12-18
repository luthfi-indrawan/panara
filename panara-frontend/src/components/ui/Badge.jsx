import React from "react";
import { cn } from "@/lib/utils";

export function Badge({ children, className, variant = "neutral" }) {
  const styles = {
    neutral: "bg-surface-subtle text-ink-secondary",
    navy: "bg-navy-soft text-navy",
    gold: "bg-gold-soft text-[#7A5915]",
    normal: "bg-normal-bg text-normal",
    danger: "bg-anomaly-high-bg text-anomaly-high",
    warn: "bg-anomaly-warn-bg text-anomaly-warn",
    info: "bg-clarified-bg text-clarified",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.04em] rounded-[2px] whitespace-nowrap",
        styles[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
