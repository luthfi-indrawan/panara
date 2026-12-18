import React from "react";
import Lottie from "lottie-react";
import { AlertCircle, RotateCcw } from "lucide-react";
import emptyAnim from "@/assets/lottie/empty-state.json";
import { Button } from "./Button";
import { extractApiError } from "@/lib/utils";

export function EditorialSkeleton({ rows = 4, className = "" }) {
  return (
    <div
      className={`space-y-3 animate-pulse ${className}`}
      aria-busy="true"
      aria-label="Memuat data"
    >
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="py-3 border-b border-hairline">
          <div className="h-3.5 w-1/4 bg-surface-subtle rounded-[2px] mb-2" />
          <div className="h-4 w-3/4 bg-surface-subtle rounded-[2px]" />
        </div>
      ))}
    </div>
  );
}

export function KpiSkeleton({ count = 4 }) {
  return (
    <div
      className={`grid grid-cols-2 lg:grid-cols-${count} gap-6 animate-pulse`}
    >
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="border-t-2 border-hairline pt-4">
          <div className="h-3 w-24 bg-surface-subtle rounded-[2px] mb-3" />
          <div className="h-8 w-36 bg-surface-subtle rounded-[2px]" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title = "Belum ada data tersedia",
  description,
  action,
}) {
  return (
    <div className="py-12 px-4 text-center flex flex-col items-center justify-center">
      <div className="w-20 h-20 mb-3 opacity-90">
        <Lottie animationData={emptyAnim} loop />
      </div>
      <h4 className="text-base font-semibold text-ink-primary">{title}</h4>
      {description && (
        <p className="text-sm text-ink-muted mt-1 max-w-md">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, title = "Gagal memuat data" }) {
  const parsed = extractApiError(error);
  return (
    <div
      role="alert"
      className="py-8 px-6 bg-anomaly-high-bg/60 border-l-2 border-anomaly-high rounded-[2px] text-left"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-anomaly-high shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-semibold text-anomaly-high">{title}</h4>
          <p className="text-sm text-ink-primary mt-1">{parsed.message}</p>
          {parsed.detail && (
            <p className="text-xs font-mono text-ink-secondary mt-1 break-words">
              {parsed.detail}
            </p>
          )}
          {parsed.code > 0 && (
            <p className="text-[11px] font-mono text-ink-muted mt-1">
              Kode HTTP: {parsed.code}
            </p>
          )}
          {onRetry && (
            <div className="mt-4">
              <Button variant="secondary" size="sm" onClick={onRetry}>
                <RotateCcw className="w-3.5 h-3.5" />
                Coba Lagi
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
