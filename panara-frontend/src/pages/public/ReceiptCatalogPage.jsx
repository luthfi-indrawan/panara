import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { receiptService } from "@/services/receipt.service";
import { regionService } from "@/services/region.service";
import { FISCAL_YEARS, BUDGET_CYCLES } from "@/lib/constants";
import { formatRupiah, formatDateID } from "@/lib/format";
import { Input, Select } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

export default function ReceiptCatalogPage() {
  const [q, setQ] = useState("");
  const [regionCode, setRegionCode] = useState("");
  const [includeSubregions, setIncludeSubregions] = useState(true);
  const [fiscalYear, setFiscalYear] = useState("");
  const [budgetCycle, setBudgetCycle] = useState("");
  const [flagStatus, setFlagStatus] = useState("");
  const [vendor, setVendor] = useState("");
  const [page, setPage] = useState(1);

  const regionsQuery = useQuery({
    queryKey: ["regions-flat"],
    queryFn: () => regionService.listRegions({ limit: 100 }),
    staleTime: 60 * 60 * 1000,
  });

  const receiptsQuery = useQuery({
    queryKey: [
      "public-receipts",
      q,
      regionCode,
      includeSubregions,
      fiscalYear,
      budgetCycle,
      flagStatus,
      vendor,
      page,
    ],
    queryFn: () =>
      receiptService.listPublicReceipts({
        ...(q ? { q } : {}),
        ...(regionCode
          ? { region_code: regionCode, include_subregions: includeSubregions }
          : {}),
        ...(fiscalYear ? { fiscal_year: Number(fiscalYear) } : {}),
        ...(budgetCycle ? { budget_cycle: budgetCycle } : {}),
        ...(flagStatus ? { flag_status: flagStatus } : {}),
        ...(vendor ? { vendor } : {}),
        page,
        limit: 15,
      }),
  });

  return (
    <div className="max-w-[1280px] mx-auto px-6 lg:px-12 py-10 space-y-8">
      <div className="border-b border-hairline pb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-gold">
          Digital Public Receipt
        </p>
        <h1 className="text-3xl sm:text-[40px] font-bold tracking-tight text-ink-primary mt-1">
          Katalog Nota Kas Publik
        </h1>
        <p className="text-sm text-ink-secondary mt-2 max-w-2xl">
          Telusuri seluruh transaksi belanja pemerintah yang telah diverifikasi
          dan dipublikasikan, lengkap dengan nomor SP2D, penyedia barang/jasa,
          dan indikator kewajaran harga.
        </p>
      </div>

      {/* Filters */}
      <div className="bg-pure-white border border-hairline rounded-[4px] p-5 shadow-[var(--shadow-float-soft)] space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-3">
          <Input
            label="Cari Transaksi"
            placeholder="SP2D, judul, OPD, item..."
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Wilayah"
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
          <Select
            label="Status Harga"
            value={flagStatus}
            onChange={(e) => {
              setFlagStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua Status</option>
            <option value="NORMAL">Harga Wajar (NORMAL)</option>
            <option value="HIGH_DEVIATION">Deviasi Tinggi</option>
            <option value="CLARIFIED">Sudah Diklarifikasi</option>
          </Select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <Input
            label="Rekanan / Vendor"
            placeholder="Nama penyedia..."
            value={vendor}
            onChange={(e) => {
              setVendor(e.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Siklus"
            value={budgetCycle}
            onChange={(e) => {
              setBudgetCycle(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua Siklus</option>
            {BUDGET_CYCLES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
          <label className="flex items-center gap-2 text-xs text-ink-secondary pb-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeSubregions}
              onChange={(e) => {
                setIncludeSubregions(e.target.checked);
                setPage(1);
              }}
              className="accent-navy"
            />
            Sertakan sub-wilayah (Provinsi → Kab/Kota)
          </label>
        </div>
      </div>

      {/* Results */}
      {receiptsQuery.isLoading && <EditorialSkeleton rows={6} />}
      {receiptsQuery.isError && (
        <ErrorState
          error={receiptsQuery.error}
          onRetry={receiptsQuery.refetch}
        />
      )}
      {receiptsQuery.data && receiptsQuery.data.data?.length === 0 && (
        <EmptyState
          title="Tidak ada Nota Kas ditemukan"
          description="Coba ubah filter wilayah, tahun anggaran, atau kata kunci pencarian."
        />
      )}
      {receiptsQuery.data && receiptsQuery.data.data?.length > 0 && (
        <div className="divide-y divide-hairline border-t border-hairline">
          {receiptsQuery.data.data.map((r) => (
            <Link
              key={r.id}
              to={`/nota-kas/${r.id}`}
              className="py-5 flex flex-wrap items-start justify-between gap-4 hover:bg-surface-subtle/50 px-2 -mx-2 rounded-[2px] transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted mb-1">
                  <span className="font-mono text-navy font-semibold">
                    {r.sp2d_number}
                  </span>
                  <span>·</span>
                  <span>{r.region?.name}</span>
                  <span>·</span>
                  <span>{formatDateID(r.transaction_date)}</span>
                </div>
                <h3 className="text-base font-semibold text-ink-primary">
                  {r.title}
                </h3>
                <p className="text-xs text-ink-secondary mt-1">
                  {r.opd_name} →{" "}
                  <span className="font-medium">{r.vendor_name}</span>
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  {r.high_deviation_items_count > 0 && (
                    <Badge variant="danger">
                      <AlertTriangle className="w-3 h-3" />
                      {r.high_deviation_items_count} Deviasi Tinggi
                    </Badge>
                  )}
                  {r.has_official_clarification && (
                    <Badge variant="info">
                      <CheckCircle2 className="w-3 h-3" />
                      Klarifikasi Resmi
                    </Badge>
                  )}
                </div>
              </div>
              <div className="text-right shrink-0">
                <p className="text-base font-bold font-mono tabular-nums text-navy">
                  {formatRupiah(r.total_amount)}
                </p>
                <p className="text-[11px] uppercase tracking-[0.06em] text-normal mt-0.5">
                  {r.payment_status}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}

      <Pagination
        metadata={receiptsQuery.data?.metadata}
        onPageChange={setPage}
      />
    </div>
  );
}
