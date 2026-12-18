import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import * as echarts from "echarts";
import {
  UploadCloud,
  ReceiptText,
  ShieldAlert,
  ArrowRight,
  ArrowUpRight,
  FileSpreadsheet,
  CheckCircle2,
  TrendingUp,
  BarChart3,
  Clock,
  Layers,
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

const FISCAL_YEARS = [2024, 2025, 2026];

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[char];
  });

const truncateText = (text, maxLen = 16) => {
  const clean = String(text ?? "").trim();
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, Math.max(1, maxLen - 1)).trimEnd() + "…";
};

function AbsorptionGauge({ rate = 0 }) {
  const chartRef = useRef(null);
  const numericRate = Number(rate) || 0;
  const clamped = Math.max(0, Math.min(100, numericRate));

  useEffect(() => {
    if (!chartRef.current) return;

    const chart = echarts.init(chartRef.current);
    const activeColor =
      numericRate >= 75 ? "#1C5D4B" : numericRate >= 45 ? "#B8892E" : "#B45309";

    chart.setOption({
      series: [
        {
          type: "gauge",
          startAngle: 205,
          endAngle: -25,
          min: 0,
          max: 100,
          radius: "96%",
          center: ["50%", "64%"],
          progress: {
            show: true,
            width: 14,
            roundCap: true,
            itemStyle: { color: activeColor },
          },
          axisLine: {
            roundCap: true,
            lineStyle: {
              width: 14,
              color: [[1, "#E6ECF2"]],
            },
          },
          pointer: { show: false },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { show: false },
          title: {
            show: true,
            offsetCenter: [0, "14%"],
            color: "#64748B",
            fontSize: 10,
            fontWeight: 600,
            fontFamily: "Public Sans, sans-serif",
          },
          detail: {
            valueAnimation: true,
            offsetCenter: [0, "-16%"],
            fontSize: 22,
            fontWeight: 700,
            fontFamily: "JetBrains Mono, monospace",
            color: "#0F2544",
            formatter: () => formatPercent(numericRate),
          },
          data: [{ value: clamped, name: "SERAPAN" }],
        },
      ],
    });

    const onResize = () => chart.resize();
    let ro;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(onResize);
      ro.observe(chartRef.current);
    } else {
      window.addEventListener("resize", onResize);
    }

    return () => {
      if (ro) ro.disconnect();
      else window.removeEventListener("resize", onResize);
      chart.dispose();
    };
  }, [clamped, numericRate]);

  return (
    <div
      ref={chartRef}
      className="w-full h-[156px]"
      aria-label={`Tingkat serapan anggaran ${formatPercent(numericRate)}`}
    />
  );
}

function RegionComparisonChart({ regions = [] }) {
  const chartRef = useRef(null);

  const topRegions = useMemo(() => {
    return [...regions]
      .sort(
        (a, b) =>
          (Number(b.total_allocated) || 0) - (Number(a.total_allocated) || 0),
      )
      .slice(0, 8);
  }, [regions]);

  useEffect(() => {
    if (!chartRef.current || !topRegions.length) return;

    const chart = echarts.init(chartRef.current);

    chart.setOption({
      grid: { left: 56, right: 16, top: 36, bottom: 52 },
      legend: {
        top: 0,
        right: 0,
        itemWidth: 10,
        itemHeight: 10,
        textStyle: {
          color: "#475569",
          fontFamily: "Public Sans, sans-serif",
          fontSize: 11,
          fontWeight: 500,
        },
      },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        confine: true,
        backgroundColor: "#0F2544",
        borderColor: "#B8892E",
        borderWidth: 1,
        textStyle: {
          color: "#FAF8F4",
          fontFamily: "Public Sans, sans-serif",
          fontSize: 12,
        },
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const r = topRegions[idx];
          if (!r) return "";
          const name = escapeHtml(r.region_name || r.region_code);
          const anomalies = Number(r.unclarified_anomalies_count) || 0;
          return `
            <div style="font-weight:700;margin-bottom:5px;color:#FDE68A">${name}</div>
            <div>Disalurkan: <span style="font-family:JetBrains Mono,monospace;font-weight:600">${formatRupiahCompact(r.total_allocated)}</span></div>
            <div>Dibelanjakan: <span style="font-family:JetBrains Mono,monospace;font-weight:600">${formatRupiahCompact(r.total_spent)}</span></div>
            <div>Serapan: <span style="font-family:JetBrains Mono,monospace;font-weight:600">${formatPercent(r.overall_absorption_rate)}</span></div>
            ${anomalies > 0 ? `<div style="color:#FDA4AF;margin-top:3px">⚠ ${anomalies} anomali terbuka</div>` : ""}
          `;
        },
      },
      xAxis: {
        type: "category",
        data: topRegions.map((r) =>
          truncateText(r.region_name || r.region_code, 14),
        ),
        axisLine: { lineStyle: { color: "#CBD5E1" } },
        axisTick: { show: false },
        axisLabel: {
          color: "#475569",
          fontFamily: "Public Sans, sans-serif",
          fontSize: 10.5,
          interval: 0,
          rotate: topRegions.length > 5 ? 18 : 0,
        },
      },
      yAxis: {
        type: "value",
        splitNumber: 4,
        splitLine: {
          lineStyle: { color: "#E2E8F0", type: "dashed" },
        },
        axisLabel: {
          color: "#64748B",
          fontFamily: "JetBrains Mono, monospace",
          fontSize: 10,
          formatter: (val) => formatRupiahCompact(val).replace(/^Rp\s?/, ""),
        },
      },
      series: [
        {
          name: "Disalurkan",
          type: "bar",
          barMaxWidth: 24,
          itemStyle: {
            color: "#0F2544",
            borderRadius: [3, 3, 0, 0],
          },
          data: topRegions.map((r) => Number(r.total_allocated) || 0),
        },
        {
          name: "Dibelanjakan",
          type: "bar",
          barMaxWidth: 24,
          itemStyle: {
            color: "#1C5D4B",
            borderRadius: [3, 3, 0, 0],
          },
          data: topRegions.map((r) => Number(r.total_spent) || 0),
        },
      ],
    });

    const onResize = () => chart.resize();
    let ro;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(onResize);
      ro.observe(chartRef.current);
    } else {
      window.addEventListener("resize", onResize);
    }

    return () => {
      if (ro) ro.disconnect();
      else window.removeEventListener("resize", onResize);
      chart.dispose();
    };
  }, [topRegions]);

  return (
    <div
      ref={chartRef}
      className="w-full h-[270px]"
      aria-label="Grafik perbandingan anggaran antar wilayah"
    />
  );
}

export default function AdminDashboardPage() {
  const { profile } = useAuth();
  const { regionCode, levelLabel } = useRegionScope();
  const [fiscalYear, setFiscalYear] = useState(2026);

  const macroQuery = useQuery({
    queryKey: ["admin-dashboard-macro", regionCode, fiscalYear],
    queryFn: () =>
      budgetService.getMacroSummary({
        fiscal_year: fiscalYear,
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

  const allRegions = macroQuery.data?.regions || [];
  const ownMacro =
    allRegions.find((r) => r.region_code === regionCode) ||
    macroQuery.data?.scope_totals;

  const stagingJobs = stagingJobsQuery.data?.data || [];
  const stagingTotal =
    stagingJobsQuery.data?.metadata?.total_items ?? stagingJobs.length;
  const stagingRowsShown = stagingJobs.reduce(
    (sum, job) => sum + (Number(job.total_rows_extracted) || 0),
    0,
  );

  const anomalies = anomaliesQuery.data?.data || [];
  const anomaliesTotal =
    anomaliesQuery.data?.metadata?.total_items ??
    ownMacro?.unclarified_anomalies_count ??
    anomalies.length;
  const maxDeviation = Math.max(
    ...anomalies.map((a) => Math.max(0, Number(a.deviation_pct) || 0)),
    1,
  );

  const allocated = Number(ownMacro?.total_allocated) || 0;
  const spent = Number(ownMacro?.total_spent) || 0;
  const remaining = Math.max(0, allocated - spent);
  const absorptionPct = Number(ownMacro?.overall_absorption_rate) || 0;
  const spentRatio =
    allocated > 0 ? Math.min(100, (spent / allocated) * 100) : 0;

  const openAnomaliesCount = ownMacro?.unclarified_anomalies_count ?? 0;

  return (
    <div className="space-y-6 pb-8">
      {/* Command Header */}
      <header className="relative overflow-hidden rounded-[6px] bg-navy text-ink-inverse border-b-4 border-b-gold shadow-sm">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #FAF8F4 1px, transparent 1px), linear-gradient(to bottom, #FAF8F4 1px, transparent 1px)",
            backgroundSize: "32px 32px",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 w-72 h-72 rounded-full bg-gold/20 blur-3xl"
        />

        <div className="relative p-6 sm:p-7 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[#F3D58D]">
                <Layers className="w-3 h-3" />
                {levelLabel} · Kode {regionCode}
              </span>
              <span className="px-2 py-1 rounded-full bg-white/5 border border-white/10 text-white/75 font-mono">
                TA {fiscalYear} · MURNI
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight text-white">
              {profile?.region?.name || profile?.department_name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-white/80 pt-0.5">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    stagingTotal > 0 ? "bg-[#FBBF24]" : "bg-emerald-400"
                  }`}
                />
                {stagingTotal > 0
                  ? `${stagingTotal} berkas CSV menunggu review`
                  : "Tidak ada antrean CSV"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    openAnomaliesCount > 0 ? "bg-rose-400" : "bg-emerald-400"
                  }`}
                />
                {openAnomaliesCount > 0
                  ? `${openAnomaliesCount} anomali harga belum diklarifikasi`
                  : "Tidak ada anomali terbuka"}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to="/admin/ingestion"
              className="inline-flex items-center gap-2 bg-gold text-[#0F2544] font-semibold text-xs px-4 py-2.5 rounded-[3px] hover:brightness-105 transition"
            >
              <UploadCloud className="w-4 h-4" /> Unggah CSV
            </Link>
            <Link
              to="/admin/nota-kas/baru"
              className="inline-flex items-center gap-2 bg-white/10 border border-white/25 text-white font-medium text-xs px-4 py-2.5 rounded-[3px] hover:bg-white/20 transition"
            >
              <ReceiptText className="w-4 h-4" /> Input Nota Kas
            </Link>
          </div>
        </div>
      </header>

      {/* Bento KPI & Realisasi */}
      {macroQuery.isLoading && <KpiSkeleton count={4} />}
      {macroQuery.isError && (
        <ErrorState error={macroQuery.error} onRetry={macroQuery.refetch} />
      )}
      {ownMacro && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Hero Budget Execution Card */}
          <section className="lg:col-span-7 bg-pure-white border border-hairline rounded-[6px] p-5 sm:p-6 flex flex-col justify-between gap-5 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gold">
                  Eksekusi Anggaran · {fiscalYear}
                </p>
                <h2 className="text-base font-bold text-ink-primary mt-0.5">
                  Ringkasan Pagu & Realisasi
                </h2>
              </div>

              <div
                className="inline-flex p-0.5 rounded-[4px] bg-surface-subtle border border-hairline"
                role="tablist"
                aria-label="Pilih tahun anggaran"
              >
                {FISCAL_YEARS.map((yr) => {
                  const active = fiscalYear === yr;
                  return (
                    <button
                      key={yr}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFiscalYear(yr)}
                      className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-[3px] transition cursor-pointer ${
                        active
                          ? "bg-navy text-white shadow-sm"
                          : "text-ink-muted hover:text-ink-primary"
                      }`}
                    >
                      {yr}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
              <div className="sm:col-span-5 flex flex-col items-center justify-center rounded-[4px] bg-surface-subtle/70 border border-hairline px-2 pt-1 pb-2">
                <AbsorptionGauge rate={absorptionPct} />
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-secondary -mt-3">
                  <TrendingUp className="w-3.5 h-3.5 text-spent" />
                  {absorptionPct >= 75
                    ? "Penyerapan optimal"
                    : absorptionPct >= 45
                      ? "Penyerapan moderat"
                      : "Perlu akselerasi belanja"}
                </span>
              </div>

              <div className="sm:col-span-7 space-y-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                    Total Disalurkan
                  </p>
                  <p className="text-3xl font-bold text-navy font-mono tabular-nums tracking-tight mt-0.5">
                    {formatRupiahCompact(allocated)}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-hairline">
                  <div>
                    <p className="text-[11px] text-ink-muted flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-spent" />
                      Dibelanjakan
                    </p>
                    <p className="text-lg font-bold text-spent font-mono tabular-nums mt-0.5">
                      {formatRupiahCompact(spent)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-ink-muted flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-slate-300" />
                      Sisa Pagu
                    </p>
                    <p className="text-lg font-bold text-ink-primary font-mono tabular-nums mt-0.5">
                      {formatRupiahCompact(remaining)}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Segmented Ratio Track */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted">
                <span>Realisasi {formatPercent(absorptionPct)}</span>
                <span>0% — 100%</span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-200/80 overflow-hidden flex">
                <div
                  className="h-full bg-spent transition-all duration-500 rounded-full"
                  style={{ width: `${spentRatio}%` }}
                />
              </div>
            </div>
          </section>

          {/* Right Stack: High-Contrast Triage Counters */}
          <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-5">
            <Link
              to="/admin/klarifikasi"
              className={`group rounded-[6px] border border-hairline p-5 flex flex-col justify-between transition hover:shadow-sm ${
                openAnomaliesCount > 0
                  ? "bg-rose-50/60 border-l-4 border-l-anomaly-high"
                  : "bg-pure-white border-l-4 border-l-spent"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
                    Anomali Terbuka
                  </p>
                  <p
                    className={`text-4xl font-bold font-mono tabular-nums mt-1.5 ${
                      openAnomaliesCount > 0
                        ? "text-anomaly-high"
                        : "text-spent"
                    }`}
                  >
                    {openAnomaliesCount}
                  </p>
                </div>
                <div
                  className={`p-2.5 rounded-[4px] ${
                    openAnomaliesCount > 0
                      ? "bg-rose-100 text-anomaly-high"
                      : "bg-emerald-50 text-spent"
                  }`}
                >
                  {openAnomaliesCount > 0 ? (
                    <ShieldAlert className="w-5 h-5" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5" />
                  )}
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-black/5 flex items-center justify-between text-xs">
                <span className="text-ink-secondary font-medium">
                  {openAnomaliesCount > 0
                    ? "Segera terbitkan klarifikasi resmi"
                    : "Seluruh item berada dalam batas wajar"}
                </span>
                <ArrowUpRight className="w-4 h-4 text-ink-muted group-hover:text-navy group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition shrink-0" />
              </div>
            </Link>

            <Link
              to="/admin/ingestion"
              className={`group rounded-[6px] border border-hairline p-5 flex flex-col justify-between transition hover:shadow-sm ${
                stagingTotal > 0
                  ? "bg-gold-soft/45 border-l-4 border-l-gold"
                  : "bg-pure-white border-l-4 border-l-navy"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
                    Antrean CSV (STAGING)
                  </p>
                  <p className="text-4xl font-bold font-mono tabular-nums text-navy mt-1.5">
                    {stagingTotal}
                  </p>
                </div>
                <div className="p-2.5 rounded-[4px] bg-white/80 border border-hairline text-navy">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-black/5 flex items-center justify-between text-xs">
                <span className="text-ink-secondary font-medium">
                  {stagingJobs.length > 0
                    ? `${stagingRowsShown} baris terekstrak dari ${stagingJobs.length} berkas teratas`
                    : "Semua unggahan CSV selesai ditinjau"}
                </span>
                <ArrowUpRight className="w-4 h-4 text-ink-muted group-hover:text-navy group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition shrink-0" />
              </div>
            </Link>
          </div>
        </div>
      )}

      {/* Multi-Region Chart (otomatis tampil untuk scope Pusat/Provinsi yang punya >1 wilayah) */}
      {allRegions.length > 1 && (
        <section className="bg-pure-white border border-hairline rounded-[6px] p-5 sm:p-6 space-y-3 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-ink-primary flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-navy" />
                Perbandingan Alokasi & Realisasi Wilayah
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Top {Math.min(8, allRegions.length)} wilayah berdasarkan pagu
                disalurkan · TA {fiscalYear}
              </p>
            </div>
            <Badge variant="neutral">{allRegions.length} wilayah</Badge>
          </div>
          <RegionComparisonChart regions={allRegions} />
        </section>
      )}

      {/* Action Queues: Asymmetric 7 / 5 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* High Deviation Anomalies */}
        <section className="lg:col-span-7 bg-pure-white border border-hairline rounded-[6px] p-5 sm:p-6 space-y-4 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
          <div className="flex items-center justify-between gap-3 border-b border-hairline pb-3">
            <div>
              <h2 className="text-base font-bold text-ink-primary flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-anomaly-high" />
                Anomali Harga Wilayah
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Urutan deviasi tertinggi relatif terhadap daftar terbuka
                {anomaliesTotal > anomalies.length
                  ? ` (${anomalies.length} dari ${anomaliesTotal})`
                  : ""}
              </p>
            </div>
            <Link
              to="/admin/klarifikasi"
              className="text-xs font-semibold text-navy hover:underline inline-flex items-center gap-1 shrink-0"
            >
              Tindak Lanjut <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {anomaliesQuery.isLoading && <EditorialSkeleton rows={3} />}
          {anomaliesQuery.isError && (
            <ErrorState
              error={anomaliesQuery.error}
              onRetry={anomaliesQuery.refetch}
            />
          )}
          {!anomaliesQuery.isLoading &&
            !anomaliesQuery.isError &&
            anomalies.length === 0 && (
              <div className="py-10 px-4 text-center rounded-[4px] border border-dashed border-hairline bg-surface-subtle/60">
                <CheckCircle2 className="w-7 h-7 text-spent mx-auto mb-2" />
                <p className="text-sm font-semibold text-ink-primary">
                  Tidak ada deviasi harga tinggi
                </p>
                <p className="text-xs text-ink-muted mt-0.5">
                  Semua item belanja wilayah ini berada dalam rentang wajar.
                </p>
              </div>
            )}

          {anomalies.length > 0 && (
            <div className="space-y-3">
              {anomalies.map((a, idx) => {
                const dev = Math.max(0, Number(a.deviation_pct) || 0);
                const barWidth = Math.min(
                  100,
                  Math.max(8, (dev / maxDeviation) * 100),
                );

                return (
                  <div
                    key={a.item_id}
                    className="p-3.5 rounded-[4px] border border-hairline bg-surface-subtle/40 hover:bg-surface-subtle hover:border-border-strong transition space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="mt-0.5 w-6 h-6 rounded-[3px] bg-navy/5 text-navy text-[11px] font-mono font-bold flex items-center justify-center shrink-0">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-ink-primary truncate">
                            {a.item_name}
                          </p>
                          <p className="text-xs text-ink-muted truncate mt-0.5">
                            {a.opd_name}
                          </p>
                        </div>
                      </div>
                      <Badge
                        variant="danger"
                        className="font-mono tabular-nums shrink-0"
                      >
                        +{formatPercent(a.deviation_pct)}
                      </Badge>
                    </div>

                    <div className="pl-9">
                      <div className="h-1.5 w-full rounded-full bg-rose-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-anomaly-high transition-all duration-500"
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Pending Ingestion Jobs */}
        <section className="lg:col-span-5 bg-pure-white border border-hairline rounded-[6px] p-5 sm:p-6 space-y-4 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
          <div className="flex items-center justify-between gap-3 border-b border-hairline pb-3">
            <div>
              <h2 className="text-base font-bold text-ink-primary flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-gold" />
                Antrean Review CSV
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Status STAGING siap diverifikasi
              </p>
            </div>
            <Link
              to="/admin/ingestion"
              className="text-xs font-semibold text-navy hover:underline inline-flex items-center gap-1 shrink-0"
            >
              Semua <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {stagingJobsQuery.isLoading && <EditorialSkeleton rows={3} />}
          {stagingJobsQuery.isError && (
            <ErrorState
              error={stagingJobsQuery.error}
              onRetry={stagingJobsQuery.refetch}
            />
          )}
          {!stagingJobsQuery.isLoading &&
            !stagingJobsQuery.isError &&
            stagingJobs.length === 0 && (
              <div className="py-10 px-4 text-center rounded-[4px] border border-dashed border-hairline bg-surface-subtle/60">
                <CheckCircle2 className="w-7 h-7 text-spent mx-auto mb-2" />
                <p className="text-sm font-semibold text-ink-primary">
                  Antrean bersih
                </p>
                <p className="text-xs text-ink-muted mt-0.5">
                  Tidak ada berkas CSV menunggu tinjauan.
                </p>
              </div>
            )}

          {stagingJobs.length > 0 && (
            <div className="space-y-2.5">
              {stagingJobs.map((job) => (
                <Link
                  key={job.job_id}
                  to={`/admin/ingestion/${job.job_id}`}
                  className="group flex items-center justify-between gap-3 p-3 rounded-[4px] border border-hairline hover:border-navy/40 hover:bg-surface-subtle/70 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-[4px] bg-gold-soft/70 border border-gold/25 flex items-center justify-center text-navy shrink-0">
                      <FileSpreadsheet className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink-primary group-hover:text-navy truncate">
                        {job.original_filename}
                      </p>
                      <p className="text-[11px] text-ink-muted flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3 shrink-0" />
                        {formatDateTimeWIB(job.created_at)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Badge variant="warn" className="font-mono tabular-nums">
                      {job.total_rows_extracted} baris
                    </Badge>
                    <ArrowRight className="w-3.5 h-3.5 text-ink-muted group-hover:text-navy group-hover:translate-x-0.5 transition" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
