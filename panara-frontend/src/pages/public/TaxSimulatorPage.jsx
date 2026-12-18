import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { calculatePersonalTax, PTKP_OPTIONS } from "@/lib/taxCalculator";
import { regionService } from "@/services/region.service";
import { budgetService } from "@/services/budget.service";
import { receiptService } from "@/services/receipt.service";
import { formatRupiah, formatPercent } from "@/lib/format";
import { Input, Select } from "@/components/ui/Input";
import { EditorialSkeleton, ErrorState } from "@/components/ui/States";

export default function TaxSimulatorPage() {
  const [monthlyIncome, setMonthlyIncome] = useState("12000000");
  const [ptkpStatus, setPtkpStatus] = useState("TK/0");
  const [monthlySpend, setMonthlySpend] = useState("5000000");
  const [ppnRate, setPpnRate] = useState("0.11");
  const [regionCode, setRegionCode] = useState("00");

  const result = useMemo(
    () =>
      calculatePersonalTax({
        monthlyIncome: Number(monthlyIncome) || 0,
        ptkpStatus,
        monthlyTaxableSpend: Number(monthlySpend) || 0,
        ppnRate: Number(ppnRate) || 0.11,
      }),
    [monthlyIncome, ptkpStatus, monthlySpend, ppnRate],
  );

  const regionsQuery = useQuery({
    queryKey: ["regions-flat"],
    queryFn: () => regionService.listRegions({ limit: 100 }),
    staleTime: 60 * 60 * 1000,
  });

  const sectorsQuery = useQuery({
    queryKey: ["simulator-sectors", regionCode],
    queryFn: () =>
      budgetService.listSectorBudgets({
        region_code: regionCode,
        fiscal_year: 2026,
        budget_cycle: "MURNI",
        sort_by: "allocated_amount",
        order: "desc",
        limit: 8,
      }),
  });

  const receiptsQuery = useQuery({
    queryKey: ["simulator-receipts", regionCode],
    queryFn: () =>
      receiptService.listPublicReceipts({
        region_code: regionCode,
        include_subregions: regionCode !== "00",
        fiscal_year: 2026,
        limit: 4,
      }),
  });

  const sectors = sectorsQuery.data?.data || [];
  const totalSectorAllocated = sectors.reduce(
    (sum, s) => sum + (Number(s.allocated_amount) || 0),
    0,
  );

  return (
    <div className="max-w-[1280px] mx-auto px-6 lg:px-12 py-10 space-y-10">
      <div className="border-b border-hairline pb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-gold">
          Personal Tax Impact Simulator
        </p>
        <h1 className="text-3xl sm:text-[40px] font-bold tracking-tight text-ink-primary mt-1">
          Uangmu Jadi Apa?
        </h1>
        <p className="text-sm text-ink-secondary mt-2 max-w-2xl">
          Hitung estimasi kontribusi pajak tahunan Anda (PPh 21 & PPN) dan lihat
          alokasi proporsionalnya ke sektor layanan publik serta contoh Nota Kas
          nyata di wilayah pilihan Anda.
        </p>
        <div className="mt-3 inline-flex items-center gap-2 text-xs bg-normal-bg text-normal px-3 py-1.5 rounded-[2px]">
          <Lock className="w-3.5 h-3.5" />
          100% Client-Side (UU PDP): Data penghasilan Anda tidak pernah dikirim
          atau disimpan di server.
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 bg-pure-white border border-hairline p-6 rounded-[4px] shadow-[var(--shadow-float-soft)] space-y-4">
          <Input
            label="Penghasilan Bruto per Bulan (Rp)"
            type="number"
            min="0"
            value={monthlyIncome}
            onChange={(e) => setMonthlyIncome(e.target.value)}
          />
          <Select
            label="Status PTKP"
            value={ptkpStatus}
            onChange={(e) => setPtkpStatus(e.target.value)}
          >
            {PTKP_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          <Input
            label="Estimasi Belanja Kena PPN per Bulan (Rp)"
            type="number"
            min="0"
            value={monthlySpend}
            onChange={(e) => setMonthlySpend(e.target.value)}
          />
          <Select
            label="Tarif PPN"
            value={ppnRate}
            onChange={(e) => setPpnRate(e.target.value)}
          >
            <option value="0.11">11%</option>
            <option value="0.12">12%</option>
          </Select>
          <Select
            label="Wilayah Referensi"
            value={regionCode}
            onChange={(e) => setRegionCode(e.target.value)}
          >
            <option value="00">00 — Pemerintah Pusat</option>
            {(regionsQuery.data?.data || [])
              .filter((r) => r.region_code !== "00")
              .map((r) => (
                <option key={r.region_code} value={r.region_code}>
                  {r.region_code} — {r.name}
                </option>
              ))}
          </Select>

          <div className="pt-4 border-t border-hairline space-y-2 text-sm tabular-nums">
            <div className="flex justify-between">
              <span className="text-ink-secondary">
                Estimasi PPh 21 / tahun
              </span>
              <span className="font-mono font-medium">
                {formatRupiah(result.annualPph21)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">Estimasi PPN / tahun</span>
              <span className="font-mono font-medium">
                {formatRupiah(result.annualPpn)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-hairline text-base font-bold text-navy">
              <span>Total Kontribusi / tahun</span>
              <span className="font-mono">
                {formatRupiah(result.totalAnnualTax)}
              </span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-8">
          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-ink-primary">
              Pemetaan Proporsional per Sektor (TA 2026)
            </h2>
            {sectorsQuery.isLoading && <EditorialSkeleton rows={5} />}
            {sectorsQuery.isError && (
              <ErrorState
                error={sectorsQuery.error}
                onRetry={sectorsQuery.refetch}
              />
            )}
            {sectors.length > 0 && (
              <div className="divide-y divide-hairline bg-pure-white border border-hairline rounded-[4px]">
                {sectors.map((s) => {
                  const share =
                    totalSectorAllocated > 0
                      ? (Number(s.allocated_amount) || 0) / totalSectorAllocated
                      : 0;
                  const userShareRupiah = result.totalAnnualTax * share;
                  return (
                    <div key={s.id} className="p-4 space-y-1.5">
                      <div className="flex justify-between gap-3 text-sm">
                        <span className="font-medium text-ink-primary">
                          {s.sector_name}
                        </span>
                        <span className="font-mono font-semibold text-navy tabular-nums shrink-0">
                          {formatRupiah(userShareRupiah)}
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-surface-subtle rounded-[2px] overflow-hidden">
                        <div
                          className="h-full bg-navy"
                          style={{ width: `${Math.min(100, share * 100)}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-ink-muted tabular-nums">
                        Porsi anggaran sektor: {formatPercent(share * 100)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-ink-primary">
              Contoh Nota Kas Nyata di Wilayah Pilihan
            </h2>
            {receiptsQuery.isLoading && <EditorialSkeleton rows={3} />}
            {receiptsQuery.data?.data?.length > 0 && (
              <div className="divide-y divide-hairline border-t border-hairline">
                {receiptsQuery.data.data.map((r) => (
                  <Link
                    key={r.id}
                    to={`/nota-kas/${r.id}`}
                    className="py-3 flex justify-between gap-3 hover:text-navy"
                  >
                    <div>
                      <p className="text-sm font-medium text-ink-primary">
                        {r.title}
                      </p>
                      <p className="text-xs text-ink-muted">{r.opd_name}</p>
                    </div>
                    <span className="font-mono text-sm font-semibold tabular-nums text-navy shrink-0">
                      {formatRupiah(r.total_amount)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
