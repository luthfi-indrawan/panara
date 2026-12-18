import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Eye,
  ShieldCheck,
  Search,
  RefreshCw,
  X,
  RotateCcw,
  Cpu,
  Clock,
} from "lucide-react";
import { auditService } from "@/services/audit.service";
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from "@/lib/constants";
import { formatDateTimeWIB } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pagination } from "@/components/ui/Pagination";
import { JsonDiffModal } from "@/components/admin/JsonDiffModal";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

const CRITICAL_ACTION_PATTERN =
  /DELETE|REMOVE|HIDE|REVOKE|REJECT|DISABLE|BAN|SUSPEND|MODERAT/;
const CREATE_ACTION_PATTERN =
  /CREATE|INSERT|PUBLISH|APPROVE|VERIFY|RESTORE|ENABLE|ACTIVATE/;
const UPDATE_ACTION_PATTERN =
  /UPDATE|EDIT|UPSERT|PATCH|INGEST|UPLOAD|CLARIF|RESOLVE/;
const AUTH_ACTION_PATTERN = /LOGIN|LOGOUT|AUTH|REFRESH|SESSION/;

const getActionBadgeVariant = (action) => {
  const act = String(action || "").toUpperCase();
  if (CRITICAL_ACTION_PATTERN.test(act)) return "danger";
  if (CREATE_ACTION_PATTERN.test(act)) return "normal";
  if (UPDATE_ACTION_PATTERN.test(act)) return "warn";
  if (AUTH_ACTION_PATTERN.test(act)) return "neutral";
  return "navy";
};

const getActorInitials = (name) => {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "AD";
  return parts
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
};

const shortenId = (value) => {
  const s = String(value || "").trim();
  if (s.length <= 13) return s;
  return `${s.slice(0, 8)}…${s.slice(-4)}`;
};

export default function AdminAuditLogsPage() {
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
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
  const metadata = logsQuery.data?.metadata;
  const totalItems = metadata?.total_items ?? rows.length;
  const isPaginated = totalItems > rows.length;

  const processedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;

    return rows.filter((log) => {
      const haystack = [
        log.actor?.full_name || "Sistem",
        log.ip_address,
        log.action,
        log.entity_type,
        log.entity_id,
        log.region_code,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [rows, searchQuery]);

  const pageSummary = useMemo(() => {
    const criticalCount = rows.filter((log) =>
      CRITICAL_ACTION_PATTERN.test(String(log.action || "").toUpperCase()),
    ).length;
    const uniqueActors = new Set(
      rows.map((log) => log.actor?.full_name || "Sistem"),
    ).size;
    const uniqueEntities = new Set(
      rows.map((log) => log.entity_type).filter(Boolean),
    ).size;

    return { criticalCount, uniqueActors, uniqueEntities };
  }, [rows]);

  const hasActiveFilters = Boolean(action || entityType || searchQuery.trim());

  const resetFilters = () => {
    setAction("");
    setEntityType("");
    setSearchQuery("");
    setPage(1);
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Editorial Navy Header */}
      <header className="relative overflow-hidden rounded-[6px] bg-navy text-ink-inverse border-b-4 border-b-gold shadow-sm">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #FAF8F4 1px, transparent 1px), linear-gradient(to bottom, #FAF8F4 1px, transparent 1px)",
            backgroundSize: "32px 32px",
          }}
        />
        <div className="relative px-6 py-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[#F3D58D]">
                <ShieldCheck className="w-3 h-3" />
                Immutable · Read-Only
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/75 font-mono tabular-nums">
                {totalItems} entri tercatat
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Log Audit Immutable
            </h1>
            <p className="text-xs sm:text-sm text-white/80 max-w-2xl">
              Rekam jejak seluruh mutasi data anggaran, Nota Kas, klarifikasi,
              berita, dan akun Admin.
            </p>
          </div>

          <Button
            type="button"
            variant="subtle"
            size="sm"
            onClick={() => logsQuery.refetch()}
            disabled={logsQuery.isFetching}
            className="bg-white/10 border-white/25 text-white hover:bg-white/20 shrink-0 self-start sm:self-end"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                logsQuery.isFetching ? "animate-spin" : ""
              }`}
            />
            {logsQuery.isFetching ? "Memuat..." : "Muat Ulang"}
          </Button>
        </div>
      </header>

      {/* Summary Strip */}
      {!logsQuery.isLoading && !logsQuery.isError && rows.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-pure-white border border-hairline border-l-4 border-l-navy rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Total Rekam Jejak
            </p>
            <p className="text-xl font-bold text-navy font-mono tabular-nums mt-1">
              {totalItems}
            </p>
          </div>
          <div className="bg-pure-white border border-hairline border-l-4 border-l-anomaly-high rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Aksi Kritis / Moderasi{isPaginated ? " (Hal. Ini)" : ""}
            </p>
            <p
              className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                pageSummary.criticalCount > 0
                  ? "text-anomaly-high"
                  : "text-spent"
              }`}
            >
              {pageSummary.criticalCount}
            </p>
          </div>
          <div className="bg-pure-white border border-hairline border-l-4 border-l-spent rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Aktor Unik{isPaginated ? " (Hal. Ini)" : ""}
            </p>
            <p className="text-xl font-bold text-ink-primary font-mono tabular-nums mt-1">
              {pageSummary.uniqueActors}
            </p>
          </div>
          <div className="bg-pure-white border border-hairline border-l-4 border-l-gold rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Entitas Berbeda{isPaginated ? " (Hal. Ini)" : ""}
            </p>
            <p className="text-xl font-bold text-ink-primary font-mono tabular-nums mt-1">
              {pageSummary.uniqueEntities}
            </p>
          </div>
        </div>
      )}

      {/* Filter & Search Toolbar (semua sejajar h-10) */}
      <div className="bg-pure-white border border-hairline rounded-[6px] p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-44">
            <label
              htmlFor="audit-action"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
            >
              Aksi
            </label>
            <select
              id="audit-action"
              value={action}
              onChange={(e) => {
                setAction(e.target.value);
                setPage(1);
              }}
              className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm text-ink-primary focus:outline-none focus:border-navy"
            >
              <option value="">Semua Aksi</option>
              {AUDIT_ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div className="w-52">
            <label
              htmlFor="audit-entity"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
            >
              Entitas
            </label>
            <select
              id="audit-entity"
              value={entityType}
              onChange={(e) => {
                setEntityType(e.target.value);
                setPage(1);
              }}
              className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm text-ink-primary focus:outline-none focus:border-navy"
            >
              <option value="">Semua Entitas</option>
              {AUDIT_ENTITY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-nowrap items-end gap-2.5 w-full lg:w-auto">
          <div className="flex-1 min-w-0 lg:w-64 lg:flex-none">
            <label
              htmlFor="audit-search"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
            >
              Cari Cepat{isPaginated ? " (Hal. Ini)" : ""}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="audit-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Aktor, IP, wilayah, atau ID..."
                className="w-full h-10 pl-9 pr-8 bg-pure-white border border-border-strong rounded-[3px] text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-navy"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {hasActiveFilters && (
            <Button
              type="button"
              variant="subtle"
              onClick={resetFilters}
              className="h-10 shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </Button>
          )}
        </div>
      </div>

      {/* States & Table */}
      {logsQuery.isLoading && <EditorialSkeleton rows={6} />}
      {logsQuery.isError && (
        <ErrorState error={logsQuery.error} onRetry={logsQuery.refetch} />
      )}
      {!logsQuery.isLoading && !logsQuery.isError && rows.length === 0 && (
        <EmptyState
          title="Belum ada log audit"
          description={
            hasActiveFilters
              ? "Tidak ada aktivitas yang cocok dengan filter aktif."
              : "Mutasi data anggaran, Nota Kas, dan moderasi akan tercatat otomatis di sini."
          }
          action={
            hasActiveFilters && (
              <Button type="button" variant="subtle" onClick={resetFilters}>
                <RotateCcw className="w-3.5 h-3.5" /> Reset Filter
              </Button>
            )
          }
        />
      )}

      {!logsQuery.isLoading && !logsQuery.isError && rows.length > 0 && (
        <div className="bg-pure-white border border-hairline rounded-[6px] overflow-hidden shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
          <div className="px-4 py-2.5 border-b border-hairline bg-surface-subtle/40 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span>
              Menampilkan{" "}
              <strong className="font-mono text-ink-primary">
                {processedRows.length}
              </strong>{" "}
              dari{" "}
              <strong className="font-mono text-ink-primary">
                {totalItems}
              </strong>{" "}
              log audit
              {searchQuery && isPaginated
                ? " (pencarian pada halaman aktif)"
                : ""}
            </span>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {action && (
                <span className="px-2 py-0.5 rounded-full bg-navy/5 border border-navy/10 font-mono text-navy">
                  aksi: {action}
                </span>
              )}
              {entityType && (
                <span className="px-2 py-0.5 rounded-full bg-navy/5 border border-navy/10 font-mono text-navy">
                  entitas: {entityType}
                </span>
              )}
            </div>
          </div>

          {processedRows.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <p className="text-sm font-semibold text-ink-primary">
                Log dengan kata kunci &ldquo;{searchQuery}&rdquo; tidak
                ditemukan
              </p>
              <p className="text-xs text-ink-muted mt-1">
                {isPaginated
                  ? "Coba kata kunci lain atau periksa halaman berikutnya."
                  : "Coba ubah kata kunci pencarian Anda."}
              </p>
              <Button
                type="button"
                variant="subtle"
                size="sm"
                onClick={() => setSearchQuery("")}
                className="mt-3"
              >
                Hapus Pencarian
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-ink-primary/80 text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/60">
                    <th className="py-3 px-4">Waktu (WIB)</th>
                    <th className="py-3 px-4">Aktor &amp; IP</th>
                    <th className="py-3 px-4">Aksi</th>
                    <th className="py-3 px-4">Entitas</th>
                    <th className="py-3 px-4">Wilayah</th>
                    <th className="py-3 px-4 text-right">Perubahan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {processedRows.map((log) => {
                    const isSystem = !log.actor?.full_name;
                    const actorName = log.actor?.full_name || "Sistem";

                    return (
                      <tr
                        key={log.id}
                        className="group hover:bg-surface-subtle/60 transition-colors"
                      >
                        <td className="py-3.5 px-4 text-xs whitespace-nowrap font-mono tabular-nums text-ink-secondary">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                            {formatDateTimeWIB(log.created_at)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-[10px] font-bold border ${
                                isSystem
                                  ? "bg-surface-subtle border-border-strong text-ink-muted"
                                  : "bg-navy/10 border-navy/15 text-navy"
                              }`}
                            >
                              {isSystem ? (
                                <Cpu className="w-3.5 h-3.5" />
                              ) : (
                                getActorInitials(actorName)
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-ink-primary truncate">
                                {actorName}
                              </p>
                              <p className="text-[11px] font-mono text-ink-muted truncate">
                                {log.ip_address || "Internal / Sistem"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <Badge
                            variant={getActionBadgeVariant(log.action)}
                            className="font-mono text-[10.5px] whitespace-nowrap"
                          >
                            {log.action}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="space-y-0.5">
                            <span className="inline-flex px-2 py-0.5 rounded-[3px] bg-surface-subtle border border-hairline font-mono text-xs font-medium text-ink-primary">
                              {log.entity_type}
                            </span>
                            {log.entity_id && (
                              <p
                                className="text-[10.5px] font-mono text-ink-muted"
                                title={String(log.entity_id)}
                              >
                                ID: {shortenId(log.entity_id)}
                              </p>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="inline-flex px-2 py-0.5 rounded-[3px] bg-navy/5 border border-navy/10 font-mono text-xs font-semibold text-navy">
                            {log.region_code || "—"}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setSelectedLog(log)}
                            className="text-navy hover:bg-navy/5"
                          >
                            <Eye className="w-3.5 h-3.5" /> Lihat Diff
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {!logsQuery.isLoading && !logsQuery.isError && rows.length > 0 && (
        <Pagination metadata={metadata} onPageChange={setPage} />
      )}

      <JsonDiffModal log={selectedLog} onClose={() => setSelectedLog(null)} />
    </div>
  );
}
