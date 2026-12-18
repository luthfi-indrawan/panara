import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, AlertTriangle, CheckCircle2 } from "lucide-react";
import { budgetService } from "@/services/budget.service";
import { receiptService } from "@/services/receipt.service";
import { newsService } from "@/services/news.service";
import { FISCAL_YEARS, BUDGET_CYCLES } from "@/lib/constants";
import { formatRupiahCompact, formatPercent, formatRupiah } from "@/lib/format";
import { VantaWavesBackground } from "@/components/motion/VantaWavesBackground";
import { RoughAccent } from "@/components/motion/RoughAccent";
import { SankeyChart } from "@/components/charts/SankeyChart";
import { IndonesiaMap } from "@/components/charts/IndonesiaMap";
import { NewsCard } from "@/components/news/NewsCard";
import { Badge } from "@/components/ui/Badge";
import {
  KpiSkeleton,
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

export default function LandingPage() {
  const navigate = useNavigate();
  const [fiscalYear, setFiscalYear] = useState(2026);
  const [budgetCycle, setBudgetCycle] = useState("MURNI");

  const macroQuery = useQuery({
    queryKey: ["macro-summary", fiscalYear, budgetCycle],
    queryFn: () =>
      budgetService.getMacroSummary({
        fiscal_year: fiscalYear,
        budget_cycle: budgetCycle,
        level: 2,
      }),
  });

  const sankeyQuery = useQuery({
    queryKey: ["sankey", "00", fiscalYear, budgetCycle],
    queryFn: () =>
      budgetService.getSankey({
        region_code: "00",
        fiscal_year: fiscalYear,
        budget_cycle: budgetCycle,
      }),
  });

  const anomaliesQuery = useQuery({
    queryKey: ["anomalies-preview", fiscalYear],
    queryFn: () =>
      receiptService.listPriceAnomalies({ fiscal_year: fiscalYear, limit: 5 }),
  });

  const newsQuery = useQuery({
    queryKey: ["news-preview", fiscalYear],
    queryFn: () =>
      newsService.listPublicNews({ fiscal_year: fiscalYear, limit: 3 }),
  });

  const totals = macroQuery.data?.scope_totals;

  return (
    <div>
      {/* Hero with Vanta Waves + Sankey Diagram focus */}
      <VantaWavesBackground className="border-b border-navy/20">
        <div className="max-w-[1280px] mx-auto px-6 lg:px-12 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 text-ink-inverse">
              <p className="text-[11px] uppercase tracking-[0.14em] text-gold-bright font-semibold mb-3">
                Transparansi APBN & APBD · TA {fiscalYear}
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-[46px] font-bold leading-[1.08] tracking-[-0.025em]">
                Lacak setiap rupiah negara hingga{" "}
                <RoughAccent type="underline" color="#C99A3B">
                  Nota Kas
                </RoughAccent>
              </h1>
              <p className="text-base text-white/80 mt-4 leading-relaxed max-w-lg">
                Pantau aliran dana dari pagu yang disalurkan, realisasi belanja
                kas, hingga perbandingan kewajaran harga satuan per zona
                wilayah.
              </p>

              <div className="flex flex-wrap items-center gap-3 mt-6">
                <select
                  aria-label="Tahun Anggaran"
                  value={fiscalYear}
                  onChange={(e) => setFiscalYear(Number(e.target.value))}
                  className="bg-navy/80 border border-white/25 text-white text-sm rounded-[2px] px-3 py-2 focus:outline-none focus:border-gold-bright"
                >
                  {FISCAL_YEARS.map((y) => (
                    <option key={y} value={y}>
                      TA {y}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Siklus Anggaran"
                  value={budgetCycle}
                  onChange={(e) => setBudgetCycle(e.target.value)}
                  className="bg-navy/80 border border-white/25 text-white text-sm rounded-[2px] px-3 py-2 focus:outline-none focus:border-gold-bright"
                >
                  {BUDGET_CYCLES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-4 mt-7">
                <Link
                  to="/nota-kas"
                  className="inline-flex items-center gap-2 bg-gold text-navy font-semibold text-sm px-5 py-2.5 rounded-[2px] hover:bg-gold-bright transition-colors"
                >
                  Jelajahi Nota Kas
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/uangmu-jadi-apa"
                  className="text-sm font-medium text-white/90 border-b border-gold-bright pb-0.5 hover:text-white"
                >
                  Simulasi Pajak Saya
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7 bg-navy/55 backdrop-blur-[2px] border border-white/15 rounded-[4px] p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 mb-2 px-1">
                <span className="text-xs font-semibold uppercase tracking-[0.08em] text-white/75">
                  Aliran Dana Nasional (Sankey)
                </span>
                <Link
                  to="/wilayah/00"
                  className="text-xs text-gold-bright hover:underline inline-flex items-center gap-1"
                >
                  Drill-down Wilayah <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              {sankeyQuery.isLoading && (
                <div className="h-[340px] flex items-center justify-center text-white/60 text-sm animate-pulse">
                  Memuat diagram aliran anggaran...
                </div>
              )}
              {sankeyQuery.isError && (
                <div className="p-4 bg-white/95 rounded-[2px]">
                  <ErrorState
                    error={sankeyQuery.error}
                    onRetry={sankeyQuery.refetch}
                  />
                </div>
              )}
              {sankeyQuery.data && sankeyQuery.data.nodes?.length > 0 && (
                <SankeyChart data={sankeyQuery.data} height={340} dark />
              )}
              {sankeyQuery.data &&
                (!sankeyQuery.data.nodes ||
                  sankeyQuery.data.nodes.length === 0) && (
                  <div className="h-[260px] flex items-center justify-center text-white/70 text-sm text-center px-6">
                    Belum ada data aliran sektor untuk TA {fiscalYear} (
                    {budgetCycle}).
                  </div>
                )}
            </div>
          </div>
        </div>
      </VantaWavesBackground>

      {/* KPI Strip — Flat editorial, separated by hairlines */}
      <section className="max-w-[1280px] mx-auto px-6 lg:px-12 py-12 border-b border-hairline">
        {macroQuery.isLoading && <KpiSkeleton count={4} />}
        {macroQuery.isError && (
          <ErrorState
            error={macroQuery.error}
            onRetry={macroQuery.refetch}
            title="Gagal memuat ringkasan makro"
          />
        )}
        {totals && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="border-t-2 border-allocated pt-4">
              <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Dana Disalurkan
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-navy mt-1 tabular-nums">
                {formatRupiahCompact(totals.total_allocated)}
              </p>
              <p className="text-xs text-ink-muted mt-1 tabular-nums">
                {totals.total_published_receipts ?? 0} Nota Kas terpublikasi
              </p>
            </div>

            <div className="border-t-2 border-spent pt-4">
              <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Dana Dibelanjakan
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-spent mt-1 tabular-nums">
                {formatRupiahCompact(totals.total_spent)}
              </p>
              <p className="text-xs text-ink-muted mt-1">
                Realisasi kas terverifikasi
              </p>
            </div>

            <div className="border-t-2 border-unspent pt-4">
              <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Sisa Mengendap
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-ink-primary mt-1 tabular-nums">
                {formatRupiahCompact(totals.total_unspent)}
              </p>
              <p className="text-xs text-ink-muted mt-1">Belum terserap</p>
            </div>

            <div className="border-t-2 border-gold pt-4">
              <p className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Rasio Serapan
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-ink-primary mt-1 tabular-nums">
                {formatPercent(totals.overall_absorption_rate)}
              </p>
              <p className="text-xs mt-1">
                {Number(totals.unclarified_anomalies_count) > 0 ? (
                  <span className="text-anomaly-high font-medium tabular-nums">
                    {totals.unclarified_anomalies_count} anomali belum
                    diklarifikasi
                  </span>
                ) : (
                  <span className="text-normal inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Tidak ada anomali
                    terbuka
                  </span>
                )}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Peta Indonesia dengan pin per pulau */}
      <section className="max-w-[1280px] mx-auto px-6 lg:px-12 py-14 border-b border-hairline">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-gold">
              Sebaran Geografis
            </p>
            <h2 className="text-2xl sm:text-[28px] font-semibold text-ink-primary mt-1">
              Peta Total Anggaran per Pulau & Provinsi
            </h2>
            <p className="text-sm text-ink-secondary mt-1">
              Klik pin pulau atau titik provinsi untuk menelusuri rincian
              anggaran wilayah.
            </p>
          </div>
          <Link
            to="/wilayah/00"
            className="text-sm font-medium text-navy border-b-2 border-gold pb-0.5 hover:text-navy-hover"
          >
            Lihat Hierarki Wilayah →
          </Link>
        </div>

        <div className="bg-pure-white border border-hairline rounded-[4px] shadow-[var(--shadow-float-soft)] p-3 sm:p-5">
          <IndonesiaMap
            regions={macroQuery.data?.regions || []}
            onSelectRegion={(code) => navigate(`/wilayah/${code}`)}
            height={420}
          />
          <div className="flex flex-wrap items-center gap-5 pt-3 mt-3 border-t border-hairline text-xs text-ink-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-navy inline-block" /> Pin
              Pulau (Normal)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-full bg-anomaly-high inline-block" />{" "}
              Pin Pulau (Ada Anomali)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-spent inline-block" />{" "}
              Titik Provinsi
            </span>
          </div>
        </div>
      </section>

      {/* Radar Anomali Cuplikan */}
      <section className="max-w-[1280px] mx-auto px-6 lg:px-12 py-14 border-b border-hairline">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-anomaly-high inline-flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" /> Zone-Adjusted Price
              Reality Check
            </p>
            <h2 className="text-2xl sm:text-[28px] font-semibold text-ink-primary mt-1">
              Sorotan Deviasi Harga Tertinggi
            </h2>
          </div>
          <Link
            to="/radar-anomali"
            className="text-sm font-medium text-navy border-b-2 border-gold pb-0.5 hover:text-navy-hover"
          >
            Buka Radar Anomali →
          </Link>
        </div>

        {anomaliesQuery.isLoading && <EditorialSkeleton rows={4} />}
        {anomaliesQuery.isError && (
          <ErrorState
            error={anomaliesQuery.error}
            onRetry={anomaliesQuery.refetch}
          />
        )}
        {anomaliesQuery.data && anomaliesQuery.data.data?.length === 0 && (
          <EmptyState title="Tidak ada item deviasi tinggi terbuka" />
        )}
        {anomaliesQuery.data && anomaliesQuery.data.data?.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-ink-primary text-[11px] uppercase tracking-[0.06em] text-ink-muted">
                  <th className="py-3 pr-4">Item Belanja</th>
                  <th className="py-3 px-4">Wilayah / OPD</th>
                  <th className="py-3 px-4 text-right">Harga Satuan</th>
                  <th className="py-3 px-4 text-right">Patokan Zona</th>
                  <th className="py-3 pl-4 text-right">Deviasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {anomaliesQuery.data.data.map((item) => (
                  <tr
                    key={item.item_id}
                    className="hover:bg-surface-subtle/60 transition-colors"
                  >
                    <td className="py-3.5 pr-4">
                      <Link
                        to={`/nota-kas/${item.receipt_id}`}
                        className="font-medium text-ink-primary hover:text-navy hover:underline"
                      >
                        {item.item_name}
                      </Link>
                      <p className="text-xs text-ink-muted">
                        {item.receipt_title}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-ink-secondary">
                      <span className="font-medium text-ink-primary block">
                        {item.region?.name}
                      </span>
                      <span className="text-xs">{item.opd_name}</span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                      {formatRupiah(item.unit_price)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-ink-secondary">
                      {formatRupiah(item.benchmark_price)}
                    </td>
                    <td className="py-3.5 pl-4 text-right">
                      <Badge
                        variant="danger"
                        className="font-mono tabular-nums"
                      >
                        +{formatPercent(item.deviation_pct)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Civic News Terbaru */}
      <section className="max-w-[1280px] mx-auto px-6 lg:px-12 py-14">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-gold">
              Civic Newsroom
            </p>
            <h2 className="text-2xl sm:text-[28px] font-semibold text-ink-primary mt-1">
              Berita & Pembaruan Anggaran Terbaru
            </h2>
          </div>
          <Link
            to="/berita"
            className="text-sm font-medium text-navy border-b-2 border-gold pb-0.5 hover:text-navy-hover"
          >
            Semua Berita →
          </Link>
        </div>

        {newsQuery.isLoading && <EditorialSkeleton rows={3} />}
        {newsQuery.isError && (
          <ErrorState error={newsQuery.error} onRetry={newsQuery.refetch} />
        )}
        {newsQuery.data && newsQuery.data.data?.length === 0 && (
          <EmptyState title="Belum ada berita anggaran terpublikasi" />
        )}
        {newsQuery.data && newsQuery.data.data?.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {newsQuery.data.data.map((article) => (
              <NewsCard key={article.id} article={article} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
