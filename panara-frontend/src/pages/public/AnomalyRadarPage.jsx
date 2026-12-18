import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { receiptService } from "@/services/receipt.service";
import { regionService } from "@/services/region.service";
import { FISCAL_YEARS } from "@/lib/constants";
import {
  formatRupiah,
  formatPercent,
  formatDateID,
  formatQty,
} from "@/lib/format";
import { Select } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

export default function AnomalyRadarPage() {
  const [regionCode, setRegionCode] = useState("");
  const [fiscalYear, setFiscalYear] = useState("");
  const [page, setPage] = useState(1);

  const regionsQuery = useQuery({
    queryKey: ["regions-flat"],
    queryFn: () => regionService.listRegions({ limit: 100 }),
    staleTime: 60 * 60 * 1000,
  });

  const anomaliesQuery = useQuery({
    queryKey: ["price-anomalies", regionCode, fiscalYear, page],
    queryFn: () =>
      receiptService.listPriceAnomalies({
        ...(regionCode ? { region_code: regionCode } : {}),
        ...(fiscalYear ? { fiscal_year: Number(fiscalYear) } : {}),
        page,
        limit: 20,
      }),
  });

  return (
    <div className="max-w-[1280px] mx-auto px-6 lg:px-12 py-10 space-y-8">
      <div className="border-b border-hairline pb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-anomaly-high inline-flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5" /> Zone-Adjusted Price Reality
          Check
        </p>
        <h1 className="text-3xl sm:text-[40px] font-bold tracking-tight text-ink-primary mt-1">
          Radar Anomali Harga
        </h1>
        <p className="text-sm text-ink-secondary mt-2 max-w-2xl">
          Daftar item belanja dengan deviasi harga di atas +25% terhadap median
          nasional yang telah dikalibrasi Indeks Kemahalan Wilayah (IKK BPS) dan
          belum mendapatkan klarifikasi resmi.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-pure-white p-4 border border-hairline rounded-[4px]">
        <Select
          label="Filter Wilayah"
          value={regionCode}
          onChange={(e) => {
            setRegionCode(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Seluruh Indonesia</option>
          {(regionsQuery.data?.data || []).map((r) => (
            <option key={r.region_code} value={r.region_code}>
              {r.region_code} — {r.name}
            </option>
          ))}
        </Select>
        <Select
          label="Tahun Anggaran"
          value={fiscalYear}
          onChange={(e) => {
            setFiscalYear(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Semua Tahun</option>
          {FISCAL_YEARS.map((y) => (
            <option key={y} value={y}>
              TA {y}
            </option>
          ))}
        </Select>
      </div>

      {anomaliesQuery.isLoading && <EditorialSkeleton rows={6} />}
      {anomaliesQuery.isError && (
        <ErrorState
          error={anomaliesQuery.error}
          onRetry={anomaliesQuery.refetch}
        />
      )}
      {anomaliesQuery.data && anomaliesQuery.data.data?.length === 0 && (
        <EmptyState title="Tidak ada item deviasi tinggi yang menunggu klarifikasi" />
      )}
      {anomaliesQuery.data && anomaliesQuery.data.data?.length > 0 && (
        <div className="overflow-x-auto bg-pure-white border border-hairline rounded-[4px]">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-ink-primary text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/50">
                <th className="py-3 px-4">Item & Nota Kas</th>
                <th className="py-3 px-4">Wilayah / OPD</th>
                <th className="py-3 px-4">Tanggal</th>
                <th className="py-3 px-4 text-right">Qty</th>
                <th className="py-3 px-4 text-right">Harga Satuan</th>
                <th className="py-3 px-4 text-right">Patokan Zona</th>
                <th className="py-3 px-4 text-right">Deviasi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {anomaliesQuery.data.data.map((item) => (
                <tr key={item.item_id} className="hover:bg-surface-subtle/40">
                  <td className="py-3.5 px-4">
                    <Link
                      to={`/nota-kas/${item.receipt_id}`}
                      className="font-medium text-ink-primary hover:text-navy hover:underline"
                    >
                      {item.item_name}
                    </Link>
                    <p className="text-xs text-ink-muted">
                      {item.kbki_code} · {item.vendor_name}
                    </p>
                  </td>
                  <td className="py-3.5 px-4 text-xs">
                    <p className="font-semibold text-ink-primary">
                      {item.region?.name}
                    </p>
                    <p className="text-ink-secondary">{item.opd_name}</p>
                  </td>
                  <td className="py-3.5 px-4 text-xs whitespace-nowrap text-ink-secondary">
                    {formatDateID(item.transaction_date)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs">
                    {formatQty(item.qty)} {item.unit}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                    {formatRupiah(item.unit_price)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-ink-secondary">
                    {formatRupiah(item.benchmark_price)}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <Badge variant="danger" className="font-mono tabular-nums">
                      +{formatPercent(item.deviation_pct)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination
        metadata={anomaliesQuery.data?.metadata}
        onPageChange={setPage}
      />
    </div>
  );
}
