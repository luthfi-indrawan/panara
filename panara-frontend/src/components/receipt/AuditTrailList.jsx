import React from "react";
import { formatDateTimeWIB } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";

export function AuditTrailList({ logs = [] }) {
  if (!logs.length) {
    return (
      <p className="text-sm text-ink-muted py-4 border-t border-hairline">
        Belum ada catatan riwayat perubahan publik untuk entitas ini.
      </p>
    );
  }

  return (
    <ol className="relative border-l border-border-strong ml-2 space-y-5 py-2">
      {logs.map((log) => (
        <li key={log.id} className="pl-5 relative">
          <span className="w-2.5 h-2.5 rounded-full bg-navy border-2 border-warm-white absolute -left-[5.5px] top-1.5" />
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={
                log.action === "CLARIFY"
                  ? "gold"
                  : log.action === "PUBLISH"
                    ? "normal"
                    : "navy"
              }
            >
              {log.action}
            </Badge>
            <span className="text-xs font-mono text-ink-muted">
              {log.entity_type}
            </span>
            <span className="text-xs text-ink-muted">
              · {formatDateTimeWIB(log.created_at)}
            </span>
          </div>
          <p className="text-sm text-ink-primary mt-1">
            {log.actor?.full_name || "Sistem"}
            {log.actor?.department_name ? (
              <span className="text-ink-muted">
                {" "}
                — {log.actor.department_name}
              </span>
            ) : null}
          </p>
        </li>
      ))}
    </ol>
  );
}
