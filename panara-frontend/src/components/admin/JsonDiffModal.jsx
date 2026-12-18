import React from "react";
import { Modal } from "@/components/ui/Modal";
import { formatDateTimeWIB } from "@/lib/format";

export function JsonDiffModal({ log, onClose }) {
  return (
    <Modal
      open={Boolean(log)}
      onClose={onClose}
      title={log ? `Diff Audit: ${log.action} · ${log.entity_type}` : ""}
      subtitle={
        log
          ? `${log.actor?.full_name || "Sistem"} · ${formatDateTimeWIB(log.created_at)} · IP: ${log.ip_address || "-"}`
          : ""
      }
      size="lg"
    >
      {log && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
          <div>
            <p className="font-sans font-semibold text-ink-muted uppercase tracking-[0.06em] mb-2">
              Sebelum (before)
            </p>
            <pre className="bg-surface-subtle border border-hairline rounded-[2px] p-3 overflow-x-auto max-h-[380px]">
              {JSON.stringify(log.diff_payload?.before ?? null, null, 2)}
            </pre>
          </div>
          <div>
            <p className="font-sans font-semibold text-normal uppercase tracking-[0.06em] mb-2">
              Sesudah (after)
            </p>
            <pre className="bg-normal-bg/50 border border-normal/30 rounded-[2px] p-3 overflow-x-auto max-h-[380px]">
              {JSON.stringify(log.diff_payload?.after ?? null, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </Modal>
  );
}
