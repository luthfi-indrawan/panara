import React from "react";
import { cn } from "@/lib/utils";

const VARIANTS = {
  primary: "bg-navy text-ink-inverse hover:bg-navy-hover border border-navy",
  secondary:
    "bg-transparent text-ink-primary border border-ink-primary hover:bg-ink-primary hover:text-ink-inverse",
  subtle:
    "bg-surface-subtle text-ink-primary border border-hairline hover:bg-hairline/70",
  danger:
    "bg-anomaly-high text-white border border-anomaly-high hover:bg-[#912018]",
  ghost:
    "bg-transparent text-ink-secondary hover:text-navy hover:bg-navy-soft/60 border border-transparent",
  accent:
    "bg-transparent text-navy border-b-2 border-gold rounded-none px-0 py-1 hover:text-navy-hover",
};

const SIZES = {
  sm: "px-3 py-1.5 text-xs",
  md: "px-4 py-2.5 text-sm",
  lg: "px-6 py-3 text-sm",
};

export function Button({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  disabled = false,
  children,
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center gap-2 font-medium rounded-[2px] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy",
        variant !== "accent" && SIZES[size],
        VARIANTS[variant],
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
