import React from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  UploadCloud,
  ReceiptText,
  ShieldAlert,
  ArrowRight,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useRegionScope } from "@/hooks/useRegionScope";
import { budgetService } from "@/services/budget.service";
import { ingestionService } from "@/services/ingestion.service";
import { receiptService } from "@/services/receipt.service";
import {
  formatRupiahCompact,
  formatPercent,
  formatDateTimeWIB,
} from "@/lib/format";
import { Badge } from "@/components/ui/Badge";
import {
  KpiSkeleton,
  EditorialSkeleton,
  ErrorState,
} from "@/components/ui/States";

export default function AdminDashboardPage() {
  const { profile } = useAuth();
  const { regionCode, levelLabel } = useRegionScope();

  const macroQuery = useQuery({
    queryKey: ["admin-dashboard-macro", regionCode],
    queryFn: () =>
      budgetService.getMacroSummary({
        fiscal_year: 2026,
        budget_cycle: "MURNI",
        level: regionCode === "00" ? 1 : regionCode?.length === 2 ? 2 : 3,
      }),
  });

  const stagingJobsQuery = useQuery({
    queryKey: ["admin-dashboard-jobs"],
    queryFn: () => ingestionService.listJobs({ status: "STAGING", limit: 5 }),
  });

  const anomaliesQuery = useQuery({
    queryKey: ["admin-dashboard-anomalies", regionCode],
    queryFn: () =>
      receiptService.listPriceAnomalies({
        region_code: regionCode,
        limit: 5,
      }),
  });

  const ownMacro =
    macroQuery.data?.regions?.find((r) => r.region_code === regionCode) ||
    macroQuery.data?.scope_totals;

  return (
    <div className="space-y-8">
      <div className="border-b border-hairline pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-gold">
            {levelLabel} · Kode {regionCode}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-ink-primary mt-1">
            Dashboard Pengawasan —{" "}
            {profile?.region?.name || profile?.department_name}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin/ingestion"
            className="inline-flex items-center gap-2 bg-navy text-ink-inverse text-xs font-medium px-3.5 py-2 rounded-[2px] hover:bg-navy-hover"
          >
            <UploadCloud className="w-3.5 h-3.5" /> Unggah CSV
          </Link>
          <Link
            to="/admin/nota-kas/baru"
            className="inline-flex items-center gap-2 border border-ink-primary text-ink-primary text-xs font-medium px-3.5 py-2 rounded-[2px] hover:bg-ink-primary hover:text-ink-inverse"
          >
            <ReceiptText className="w-3.5 h-3.5" /> Input Nota Kas
          </Link>
        </div>
      </div>

      {/* KPIs */}
      {macroQuery.isLoading && <KpiSkeleton count={4} />}
      {macroQuery.isError && (
        <ErrorState error={macroQuery.error} onRetry={macroQuery.refetch} />
      )}
      {ownMacro && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-pure-white border border-hairline border-t-2 border-t-allocated p-4 rounded-[2px]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Disalurkan
            </p>
            <p className="text-2xl font-bold text-navy mt-1 tabular-nums">
              {formatRupiahCompact(ownMacro.total_allocated)}
            </p>
          </div>
          <div className="bg-pure-white border border-hairline border-t-2 border-t-spent p-4 rounded-[2px]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Dibelanjakan
            </p>
            <p className="text-2xl font-bold text-spent mt-1 tabular-nums">
              {formatRupiahCompact(ownMacro.total_spent)}
            </p>
          </div>
          <div className="bg-pure-white border border-hairline border-t-2 border-t-gold p-4 rounded-[2px]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Serapan
            </p>
            <p className="text-2xl font-bold text-ink-primary mt-1 tabular-nums">
              {formatPercent(ownMacro.overall_absorption_rate)}
            </p>
          </div>
          <div className="bg-pure-white border border-hairline border-t-2 border-t-anomaly-high p-4 rounded-[2px]">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Anomali Terbuka
            </p>
            <p className="text-2xl font-bold text-anomaly-high mt-1 tabular-nums">
              {ownMacro.unclarified_anomalies_count ?? 0}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pending Ingestion Jobs */}
        <section className="bg-pure-white border border-hairline rounded-[4px] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink-primary">
              Antrean Review CSV (STAGING)
            </h2>
            <Link
              to="/admin/ingestion"
              className="text-xs text-navy hover:underline inline-flex items-center gap-1"
            >
              Semua <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          {stagingJobsQuery.isLoading && <EditorialSkeleton rows={3} />}
          {stagingJobsQuery.isError && (
            <ErrorState
              error={stagingJobsQuery.error}
              onRetry={stagingJobsQuery.refetch}
            />
          )}
          {stagingJobsQuery.data?.data?.length === 0 && (
            <p className="text-sm text-ink-muted py-4">
              Tidak ada berkas CSV menunggu tinjauan.
            </p>
          )}
          {stagingJobsQuery.data?.data?.length > 0 && (
            <div className="divide-y divide-hairline">
              {stagingJobsQuery.data.data.map((job) => (
                <Link
                  key={job.job_id}
                  to={`/admin/ingestion/${job.job_id}`}
                  className="py-3 flex items-center justify-between gap-3 hover:text-navy"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">
                      {job.original_filename}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {formatDateTimeWIB(job.created_at)}
                    </p>
                  </div>
                  <Badge variant="warn">{job.total_rows_extracted} baris</Badge>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* High Deviation Anomalies */}
        <section className="bg-pure-white border border-hairline rounded-[4px] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink-primary flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-anomaly-high" /> Anomali
              Harga Wilayah
            </h2>
            <Link
              to="/admin/klarifikasi"
              className="text-xs text-navy hover:underline inline-flex items-center gap-1"
            >
              Tindak Lanjut <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          {anomaliesQuery.isLoading && <EditorialSkeleton rows={3} />}
          {anomaliesQuery.isError && (
            <ErrorState
              error={anomaliesQuery.error}
              onRetry={anomaliesQuery.refetch}
            />
          )}
          {anomaliesQuery.data?.data?.length === 0 && (
            <p className="text-sm text-ink-muted py-4">
              Tidak ada item deviasi tinggi terbuka.
            </p>
          )}
          {anomaliesQuery.data?.data?.length > 0 && (
            <div className="divide-y divide-hairline">
              {anomaliesQuery.data.data.map((a) => (
                <div
                  key={a.item_id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">
                      {a.item_name}
                    </p>
                    <p className="text-xs text-ink-muted truncate">
                      {a.opd_name}
                    </p>
                  </div>
                  <Badge variant="danger" className="font-mono tabular-nums">
                    +{formatPercent(a.deviation_pct)}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
