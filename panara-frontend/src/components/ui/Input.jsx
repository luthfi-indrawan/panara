import React, { forwardRef } from "react";
import { cn } from "@/lib/utils";

export const Input = forwardRef(function Input(
  { label, error, hint, className, id, ...props },
  ref,
) {
  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold uppercase tracking-[0.04em] text-ink-secondary mb-1.5"
        >
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={id}
        className={cn(
          "w-full bg-pure-white border border-border-strong rounded-[2px] px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted/70 focus:outline-none focus:border-navy focus:ring-1 focus:ring-navy transition-colors disabled:bg-surface-subtle disabled:text-ink-muted",
          error &&
            "border-anomaly-high focus:border-anomaly-high focus:ring-anomaly-high",
          className,
        )}
        {...props}
      />
      {hint && !error && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
      {error && <p className="mt-1 text-xs text-anomaly-high">{error}</p>}
    </div>
  );
});

export const Select = forwardRef(function Select(
  { label, error, hint, className, id, children, ...props },
  ref,
) {
  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold uppercase tracking-[0.04em] text-ink-secondary mb-1.5"
        >
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={id}
        className={cn(
          "w-full bg-pure-white border border-border-strong rounded-[2px] px-3 py-2 text-sm text-ink-primary focus:outline-none focus:border-navy focus:ring-1 focus:ring-navy transition-colors disabled:bg-surface-subtle",
          error && "border-anomaly-high",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      {hint && !error && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
      {error && <p className="mt-1 text-xs text-anomaly-high">{error}</p>}
    </div>
  );
});

export const Textarea = forwardRef(function Textarea(
  { label, error, hint, className, id, rows = 4, ...props },
  ref,
) {
  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold uppercase tracking-[0.04em] text-ink-secondary mb-1.5"
        >
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={id}
        rows={rows}
        className={cn(
          "w-full bg-pure-white border border-border-strong rounded-[2px] px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted/70 focus:outline-none focus:border-navy focus:ring-1 focus:ring-navy transition-colors",
          error && "border-anomaly-high",
          className,
        )}
        {...props}
      />
      {hint && !error && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
      {error && <p className="mt-1 text-xs text-anomaly-high">{error}</p>}
    </div>
  );
});
