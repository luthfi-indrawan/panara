import React from "react";
import {
  formatRupiah,
  formatQty,
  formatDateID,
  formatDecimal,
  formatPercent,
} from "@/lib/format";
import { cn } from "@/lib/utils";

export function ReceiptPaper({ receipt }) {
  if (!receipt) return null;

  const items = receipt.items || [];

  return (
    <article
      className="receipt-serrated w-full max-w-[460px] mx-auto bg-paper-receipt shadow-[var(--shadow-receipt-paper)] border border-hairline/80 px-6 py-7 font-mono text-[13px] leading-[1.55] text-ink-primary"
      aria-label="Struk Nota Kas Digital"
    >
      {/* Header */}
      <div className="text-center pb-4 border-b border-dashed border-receipt-dash">
        <p className="text-[11px] tracking-[0.2em] uppercase text-ink-muted">
          Dokumen Transparansi Publik
        </p>
        <h2 className="font-sans text-xl font-bold tracking-tight text-navy mt-1">
          PANARA
        </h2>
        <p className="text-xs font-sans font-medium text-ink-primary mt-1">
          {receipt.region?.name}
        </p>
        <p className="text-[11px] text-ink-secondary">{receipt.opd_name}</p>
        <div className="mt-3 flex items-center justify-center gap-2">
          <span className="inline-block px-2 py-0.5 border border-normal text-normal text-[10px] font-semibold tracking-[0.08em] uppercase">
            {receipt.payment_status || "LUNAS"}
          </span>
          {receipt.region?.ikk_index && (
            <span className="inline-block px-2 py-0.5 bg-surface-subtle text-ink-secondary text-[10px] tabular-nums">
              IKK {formatDecimal(receipt.region.ikk_index, 4)}
            </span>
          )}
        </div>
      </div>

      {/* Metadata */}
      <div className="py-4 border-b border-dashed border-receipt-dash space-y-1.5 text-[12px]">
        <div className="flex justify-between gap-3">
          <span className="text-ink-muted">SP2D</span>
          <span className="text-right break-all">{receipt.sp2d_number}</span>
        </div>
        {receipt.rup_code && (
          <div className="flex justify-between gap-3">
            <span className="text-ink-muted">Kode RUP</span>
            <span className="text-right">{receipt.rup_code}</span>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <span className="text-ink-muted">Tanggal</span>
          <span className="text-right">
            {formatDateID(receipt.transaction_date)}
          </span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-ink-muted">TA / Siklus</span>
          <span className="text-right">
            {receipt.fiscal_year} / {receipt.budget_cycle}
          </span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-ink-muted">Rekanan</span>
          <span className="text-right font-medium">{receipt.vendor_name}</span>
        </div>
        {receipt.budget?.sector_name && (
          <div className="flex justify-between gap-3">
            <span className="text-ink-muted">Sektor</span>
            <span className="text-right text-[11px]">
              {receipt.budget.sector_name}
            </span>
          </div>
        )}
      </div>

      {/* Title */}
      <div className="py-3 border-b border-dashed border-receipt-dash">
        <p className="font-sans text-sm font-semibold text-ink-primary">
          {receipt.title}
        </p>
      </div>

      {/* Items */}
      <div className="py-4 border-b border-dashed border-receipt-dash space-y-4">
        <p className="text-[10px] uppercase tracking-[0.12em] text-ink-muted">
          Rincian Item Belanja ({items.length})
        </p>
        {items.map((item) => {
          const isHigh = item.flag_status === "HIGH_DEVIATION";
          const isClarified = item.flag_status === "CLARIFIED";
          return (
            <div
              key={item.id || item.item_name}
              className={cn(
                "pl-2.5 border-l-2",
                isHigh
                  ? "border-anomaly-high"
                  : isClarified
                    ? "border-clarified"
                    : "border-transparent",
              )}
            >
              <div className="flex justify-between gap-2">
                <span className="font-sans font-medium text-[13px] text-ink-primary">
                  {item.item_name}
                </span>
                <span className="tabular-nums shrink-0 font-semibold">
                  {formatRupiah(item.total_price)}
                </span>
              </div>
              <div className="flex justify-between gap-2 text-[11px] text-ink-secondary mt-0.5 tabular-nums">
                <span>
                  {formatQty(item.qty)} {item.unit} ×{" "}
                  {formatRupiah(item.unit_price)}
                </span>
                {item.kbki_code && (
                  <span className="text-ink-muted">{item.kbki_code}</span>
                )}
              </div>

              {item.specs &&
                typeof item.specs === "object" &&
                Object.keys(item.specs).length > 0 && (
                  <p className="text-[11px] text-ink-muted mt-1 leading-snug">
                    {Object.entries(item.specs)
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(" · ")}
                  </p>
                )}

              {item.benchmark_price && (
                <div
                  className={cn(
                    "mt-1.5 px-2 py-1 text-[11px] rounded-[2px] tabular-nums",
                    isHigh
                      ? "bg-anomaly-high-bg text-anomaly-high"
                      : isClarified
                        ? "bg-clarified-bg text-clarified"
                        : "bg-normal-bg text-normal",
                  )}
                >
                  Patokan Zona: {formatRupiah(item.benchmark_price)} · Deviasi{" "}
                  {Number(item.deviation_pct) > 0 ? "+" : ""}
                  {formatPercent(item.deviation_pct)}
                  {item.flag_label ? ` — ${item.flag_label}` : ""}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Total */}
      <div className="pt-4 pb-2 space-y-1">
        <div className="flex justify-between items-baseline">
          <span className="text-xs uppercase tracking-[0.08em] text-ink-muted">
            Total Realisasi
          </span>
          <span className="text-lg font-bold text-navy tabular-nums">
            {formatRupiah(receipt.total_amount, { decimals: true })}
          </span>
        </div>
        <p className="text-[10px] text-ink-muted text-center pt-3">
          Sumber: {receipt.source_type || "VERIFIED"} · ID:{" "}
          {receipt.id?.slice(0, 8)}
        </p>
      </div>
    </article>
  );
}
