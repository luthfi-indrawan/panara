import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye } from "lucide-react";
import { auditService } from "@/services/audit.service";
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from "@/lib/constants";
import { formatDateTimeWIB } from "@/lib/format";
import { Select } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pagination } from "@/components/ui/Pagination";
import { JsonDiffModal } from "@/components/admin/JsonDiffModal";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

export default function AdminAuditLogsPage() {
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [page, setPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState(null);

  const logsQuery = useQuery({
    queryKey: ["admin-audit-logs", action, entityType, page],
    queryFn: () =>
      auditService.listAdminAuditLogs({
        ...(action ? { action } : {}),
        ...(entityType ? { entity_type: entityType } : {}),
        page,
        limit: 20,
      }),
  });

  const rows = logsQuery.data?.data || [];

  return (
    <div className="space-y-6">
      <div className="border-b border-hairline pb-4">
        <h1 className="text-2xl font-bold text-ink-primary">
          Log Audit Immutable
        </h1>
        <p className="text-sm text-ink-secondary mt-0.5">
          Rekam jejak seluruh mutasi data anggaran, Nota Kas, klarifikasi,
          berita, dan akun Admin.
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <Select
          label="Aksi"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
          className="w-44"
        >
          <option value="">Semua Aksi</option>
          {AUDIT_ACTIONS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </Select>
        <Select
          label="Entitas"
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          className="w-52"
        >
          <option value="">Semua Entitas</option>
          {AUDIT_ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
      </div>

      {logsQuery.isLoading && <EditorialSkeleton rows={6} />}
      {logsQuery.isError && (
        <ErrorState error={logsQuery.error} onRetry={logsQuery.refetch} />
      )}
      {rows.length === 0 && !logsQuery.isLoading && (
        <EmptyState title="Belum ada log audit" />
      )}
      {rows.length > 0 && (
        <div className="overflow-x-auto bg-pure-white border border-hairline rounded-[4px]">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-ink-primary text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/50">
                <th className="py-3 px-4">Waktu</th>
                <th className="py-3 px-4">Aktor</th>
                <th className="py-3 px-4">Aksi</th>
                <th className="py-3 px-4">Entitas</th>
                <th className="py-3 px-4">Wilayah</th>
                <th className="py-3 px-4 text-right">Diff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {rows.map((log) => (
                <tr key={log.id} className="hover:bg-surface-subtle/40">
                  <td className="py-3 px-4 text-xs whitespace-nowrap">
                    {formatDateTimeWIB(log.created_at)}
                  </td>
                  <td className="py-3 px-4 text-xs">
                    <p className="font-medium text-ink-primary">
                      {log.actor?.full_name || "Sistem"}
                    </p>
                    <p className="text-ink-muted">{log.ip_address}</p>
                  </td>
                  <td className="py-3 px-4">
                    <Badge variant="navy">{log.action}</Badge>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs">
                    {log.entity_type}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs">
                    {log.region_code}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedLog(log)}
                    >
                      <Eye className="w-3.5 h-3.5" /> Lihat Diff
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination metadata={logsQuery.data?.metadata} onPageChange={setPage} />
      <JsonDiffModal log={selectedLog} onClose={() => setSelectedLog(null)} />
    </div>
  );
}
