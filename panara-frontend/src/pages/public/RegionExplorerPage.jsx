import React, { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { regionService } from "@/services/region.service";
import { budgetService } from "@/services/budget.service";
import { FISCAL_YEARS, BUDGET_CYCLES } from "@/lib/constants";
import {
  formatDecimal,
  formatRupiahCompact,
  formatPercent,
} from "@/lib/format";
import { RegionCascadingSelector } from "@/components/region/RegionCascadingSelector";
import { SankeyChart } from "@/components/charts/SankeyChart";
import { Input, Select } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

export default function RegionExplorerPage() {
  const { regionCode = "00" } = useParams();
  const navigate = useNavigate();

  const [fiscalYear, setFiscalYear] = useState(2026);
  const [budgetCycle, setBudgetCycle] = useState("MURNI");
  const [q, setQ] = useState("");
  const [sortBy, setSortBy] = useState("sector_code");
  const [order, setOrder] = useState("asc");
  const [page, setPage] = useState(1);

  const treeQuery = useQuery({
    queryKey: ["regions-tree"],
    queryFn: () => regionService.getRegionsTree(),
    staleTime: 60 * 60 * 1000,
  });

  const detailQuery = useQuery({
    queryKey: ["region-detail", regionCode],
    queryFn: () => regionService.getRegionDetail(regionCode),
  });

  const sankeyQuery = useQuery({
    queryKey: ["sankey", regionCode, fiscalYear, budgetCycle],
    queryFn: () =>
      budgetService.getSankey({
        region_code: regionCode,
        fiscal_year: fiscalYear,
        budget_cycle: budgetCycle,
      }),
  });

  const sectorsQuery = useQuery({
    queryKey: [
      "sector-budgets",
      regionCode,
      fiscalYear,
      budgetCycle,
      q,
      sortBy,
      order,
      page,
    ],
    queryFn: () =>
      budgetService.listSectorBudgets({
        region_code: regionCode,
        fiscal_year: fiscalYear,
        budget_cycle: budgetCycle,
        ...(q ? { q } : {}),
        sort_by: sortBy,
        order,
        page,
        limit: 15,
      }),
  });

  const region = detailQuery.data;

  return (
    <div className="max-w-[1280px] mx-auto px-6 lg:px-12 py-10 space-y-10">
      <div className="border-b border-hairline pb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-gold">
          Eksplorasi Hierarki Wilayah
        </p>
        <h1 className="text-3xl sm:text-[40px] font-bold tracking-tight text-ink-primary mt-1">
          {region?.name || `Wilayah ${regionCode}`}
        </h1>
        {region && (
          <div className="flex flex-wrap items-center gap-3 mt-3 text-sm text-ink-secondary">
            <Badge variant="navy" className="font-mono">
              Kode {region.region_code}
            </Badge>
            <Badge variant="gold" className="font-mono tabular-nums">
              IKK BPS: {formatDecimal(region.ikk_index, 4)}
            </Badge>
            {region.parent && (
              <span>
                Induk: {region.parent.name} ({region.parent.region_code})
              </span>
            )}
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="bg-pure-white border border-hairline rounded-[4px] p-5 shadow-[var(--shadow-float-soft)] grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
        <div className="lg:col-span-6">
          <RegionCascadingSelector
            tree={treeQuery.data}
            value={regionCode}
            onChange={(code) => {
              setPage(1);
              navigate(`/wilayah/${code}`);
            }}
          />
        </div>
        <div className="lg:col-span-3">
          <Select
            label="Tahun Anggaran"
            value={fiscalYear}
            onChange={(e) => {
              setFiscalYear(Number(e.target.value));
              setPage(1);
            }}
          >
            {FISCAL_YEARS.map((y) => (
              <option key={y} value={y}>
                TA {y}
              </option>
            ))}
          </Select>
        </div>
        <div className="lg:col-span-3">
          <Select
            label="Siklus"
            value={budgetCycle}
            onChange={(e) => {
              setBudgetCycle(e.target.value);
              setPage(1);
            }}
          >
            {BUDGET_CYCLES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {/* Sankey */}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-ink-primary">
          Aliran Dana Wilayah
        </h2>
        <div className="bg-pure-white border border-hairline rounded-[4px] p-4">
          {sankeyQuery.isLoading && <EditorialSkeleton rows={4} />}
          {sankeyQuery.isError && (
            <ErrorState
              error={sankeyQuery.error}
              onRetry={sankeyQuery.refetch}
            />
          )}
          {sankeyQuery.data?.nodes?.length > 0 && (
            <SankeyChart data={sankeyQuery.data} height={360} />
          )}
          {sankeyQuery.data &&
            (!sankeyQuery.data.nodes ||
              sankeyQuery.data.nodes.length === 0) && (
              <EmptyState title="Belum ada data aliran sektor untuk wilayah ini" />
            )}
        </div>
      </section>

      {/* Sector table */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-xl font-semibold text-ink-primary">
            Rincian Anggaran per Sektor
          </h2>
          <div className="flex flex-nowrap items-center gap-3">
            <Input
              placeholder="Cari kode/nama sektor..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="h-10 min-w-0 flex-1 sm:w-56 sm:flex-none"
            />
            <select
              value={`${sortBy}:${order}`}
              onChange={(e) => {
                const [sb, ord] = e.target.value.split(":");
                setSortBy(sb);
                setOrder(ord);
                setPage(1);
              }}
              className="h-10 shrink-0 bg-pure-white border border-border-strong rounded-[2px] px-3 text-sm"
            >
              <option value="sector_code:asc">Kode Sektor (A–Z)</option>
              <option value="allocated_amount:desc">Pagu Terbesar</option>
              <option value="absorption_rate:desc">Serapan Tertinggi</option>
              <option value="absorption_rate:asc">Serapan Terendah</option>
            </select>
          </div>
        </div>

        {sectorsQuery.isLoading && <EditorialSkeleton rows={5} />}
        {sectorsQuery.isError && (
          <ErrorState
            error={sectorsQuery.error}
            onRetry={sectorsQuery.refetch}
          />
        )}
        {sectorsQuery.data && sectorsQuery.data.data?.length === 0 && (
          <EmptyState title="Tidak ada pos anggaran sektor ditemukan" />
        )}
        {sectorsQuery.data && sectorsQuery.data.data?.length > 0 && (
          <div className="overflow-x-auto bg-pure-white border border-hairline rounded-[4px]">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-ink-primary text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/50">
                  <th className="py-3 px-4">Kode</th>
                  <th className="py-3 px-4">Nama Sektor</th>
                  <th className="py-3 px-4 text-right">Disalurkan</th>
                  <th className="py-3 px-4 text-right">Dibelanjakan</th>
                  <th className="py-3 px-4 text-right">Sisa Mengendap</th>
                  <th className="py-3 px-4 text-right">Serapan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline tabular-nums">
                {sectorsQuery.data.data.map((row) => (
                  <tr key={row.id} className="hover:bg-surface-subtle/40">
                    <td className="py-3 px-4 font-mono text-xs text-navy font-semibold">
                      {row.sector_code}
                    </td>
                    <td className="py-3 px-4 text-ink-primary font-medium">
                      {row.sector_name}
                    </td>
                    <td className="py-3 px-4 text-right font-mono">
                      {formatRupiahCompact(row.allocated_amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-spent">
                      {formatRupiahCompact(row.spent_amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-ink-secondary">
                      {formatRupiahCompact(row.unspent_amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold">
                      {formatPercent(row.absorption_rate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          metadata={sectorsQuery.data?.metadata}
          onPageChange={setPage}
        />
      </section>
    </div>
  );
}
