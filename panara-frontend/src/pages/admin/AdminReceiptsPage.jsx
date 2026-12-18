import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  CheckSquare,
  Archive,
  Pencil,
  ReceiptText,
  Search,
  RefreshCw,
  RotateCcw,
  X,
  Copy,
  Check,
  Calendar,
  FileClock,
  Globe,
  Loader2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Banknote,
} from "lucide-react";
import { receiptService } from "@/services/receipt.service";
import { RECEIPT_STATUS_META } from "@/lib/constants";
import { formatRupiah, formatDateID } from "@/lib/format";
import { extractApiError } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

const MAX_PUBLISH_BATCH = 100;
const STATUS_TABS = ["STAGING", "PUBLISHED", "ARCHIVED"];

const TAB_ICON_META = {
  STAGING: FileClock,
  PUBLISHED: Globe,
  ARCHIVED: Archive,
};

const getStatusLabel = (s) => RECEIPT_STATUS_META[s]?.label || s;

export default function AdminReceiptsPage() {
  const queryClient = useQueryClient();
  const selectAllRef = useRef(null);

  const [status, setStatus] = useState("STAGING");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [page, setPage] = useState(1);

  const [selectedIds, setSelectedIds] = useState([]);
  const [copiedId, setCopiedId] = useState(null);

  const [archiveTarget, setArchiveTarget] = useState(null);
  const [archiveReason, setArchiveReason] = useState("");
  const [archiveError, setArchiveError] = useState("");

  const [feedback, setFeedback] = useState(null); // { type: 'success' | 'error', text: string }

  // Debounce pencarian agar tidak memanggil API pada setiap ketikan
  useEffect(() => {
    const trimmed = q.trim();
    if (trimmed === debouncedQ) return;
    const timer = setTimeout(() => {
      setDebouncedQ(trimmed);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [q, debouncedQ]);

  const listQuery = useQuery({
    queryKey: ["admin-receipts", status, debouncedQ, page],
    queryFn: () =>
      receiptService.listAdminReceipts({
        status,
        ...(debouncedQ ? { q: debouncedQ } : {}),
        page,
        limit: 20,
      }),
  });

  const invalidateRelated = () => {
    queryClient.invalidateQueries({
      predicate: (query) => {
        const key = String(query.queryKey?.[0] ?? "").toLowerCase();
        return (
          key.includes("receipt") ||
          key.includes("anomal") ||
          key.includes("dashboard")
        );
      },
    });
  };

  const publishMutation = useMutation({
    mutationFn: (ids) => receiptService.publishAdminReceipts(ids),
    onSuccess: (res) => {
      const count = res?.published_count ?? 0;
      setFeedback({
        type: "success",
        text: `${count} Nota Kas berhasil dipublikasikan.`,
      });
      setSelectedIds([]);
      invalidateRelated();
    },
    onError: (err) => {
      setFeedback({
        type: "error",
        text: extractApiError(err).display,
      });
    },
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, reason }) =>
      receiptService.archiveAdminReceipt(id, reason),
    onSuccess: (_, variables) => {
      setArchiveTarget(null);
      setArchiveReason("");
      setArchiveError("");
      setSelectedIds((prev) => prev.filter((x) => x !== variables.id));
      setFeedback({
        type: "success",
        text: "Nota Kas berhasil diarsipkan.",
      });
      invalidateRelated();
    },
    onError: (err) => {
      setArchiveError(extractApiError(err).display);
    },
  });

  const rows = listQuery.data?.data || [];
  const metadata = listQuery.data?.metadata;
  const totalItems = metadata?.total_items ?? rows.length;
  const currentPage = metadata?.page ?? page;
  const totalPages = metadata?.total_pages ?? 1;
  const isPaginated = totalItems > rows.length;

  const pageTotalAmount = useMemo(
    () => rows.reduce((sum, r) => sum + (Number(r.total_amount) || 0), 0),
    [rows],
  );

  const pageIds = useMemo(() => rows.map((r) => r.id), [rows]);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const selectedOnPage = useMemo(
    () => rows.filter((r) => selectedSet.has(r.id)),
    [rows, selectedSet],
  );
  const selectedOnPageAmount = useMemo(
    () =>
      selectedOnPage.reduce((sum, r) => sum + (Number(r.total_amount) || 0), 0),
    [selectedOnPage],
  );

  const allPageSelected =
    rows.length > 0 && selectedOnPage.length === rows.length;
  const somePageSelected = selectedOnPage.length > 0 && !allPageSelected;
  const reachedBatchCap = selectedIds.length >= MAX_PUBLISH_BATCH;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = somePageSelected;
    }
  }, [somePageSelected]);

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_PUBLISH_BATCH) return prev;
      return [...prev, id];
    });
  };

  const toggleSelectAllPage = () => {
    if (allPageSelected) {
      const pageIdSet = new Set(pageIds);
      setSelectedIds((prev) => prev.filter((id) => !pageIdSet.has(id)));
      return;
    }
    setSelectedIds((prev) => {
      const next = [...prev];
      const existing = new Set(next);
      for (const id of pageIds) {
        if (next.length >= MAX_PUBLISH_BATCH) break;
        if (!existing.has(id)) {
          next.push(id);
          existing.add(id);
        }
      }
      return next;
    });
  };

  const handleCopySp2d = async (id, sp2dNumber) => {
    try {
      await navigator.clipboard.writeText(String(sp2dNumber));
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1500);
    } catch {
      // Abaikan jika browser memblokir clipboard API
    }
  };

  const handleStatusChange = (nextTab) => {
    setStatus(nextTab);
    setSelectedIds([]);
    setPage(1);
    setFeedback(null);
  };

  const handleClearSearch = () => {
    setQ("");
    setDebouncedQ("");
    setPage(1);
  };

  const openArchiveModal = (receipt) => {
    setArchiveTarget(receipt);
    setArchiveReason("");
    setArchiveError("");
  };

  const closeArchiveModal = () => {
    if (archiveMutation.isPending) return;
    setArchiveTarget(null);
    setArchiveReason("");
    setArchiveError("");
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
        <div className="relative px-6 py-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[#F3D58D]">
                <ReceiptText className="w-3 h-3" />
                Verifikasi &amp; Arsip Kas
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/75 font-mono tabular-nums">
                {totalItems} nota ({getStatusLabel(status)})
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Manajemen Nota Kas
            </h1>
            <p className="text-xs sm:text-sm text-white/80 max-w-2xl">
              Verifikasi draf STAGING, publikasi massal (maks. 100 ID), dan
              pengarsipan aman yang tercatat pada log audit.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to="/admin/nota-kas/baru"
              className="inline-flex items-center gap-2 text-xs font-semibold bg-gold text-[#0F2544] px-3.5 py-2 rounded-[3px] hover:brightness-105 transition"
            >
              <Plus className="w-4 h-4" /> Input Nota Kas Baru
            </Link>
            <Button
              type="button"
              variant="subtle"
              size="sm"
              onClick={() => listQuery.refetch()}
              disabled={listQuery.isFetching}
              className="bg-white/10 border-white/25 text-white hover:bg-white/20"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  listQuery.isFetching ? "animate-spin" : ""
                }`}
              />
              Muat Ulang
            </Button>
          </div>
        </div>
      </header>

      {/* Summary Strip (hanya dari data response asli) */}
      {!listQuery.isLoading && !listQuery.isError && rows.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-pure-white border border-hairline border-l-4 border-l-navy rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted flex items-center gap-1.5">
              <ReceiptText className="w-3.5 h-3.5 text-navy" /> Total{" "}
              {getStatusLabel(status)}
            </p>
            <p className="text-xl font-bold text-navy font-mono tabular-nums mt-1">
              {totalItems}
            </p>
            {debouncedQ && (
              <p className="text-[10.5px] text-ink-muted font-mono mt-0.5 truncate">
                Cari: &ldquo;{debouncedQ}&rdquo;
              </p>
            )}
          </div>

          <div className="bg-pure-white border border-hairline border-l-4 border-l-spent rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted flex items-center gap-1.5">
              <Banknote className="w-3.5 h-3.5 text-spent" /> Total Nilai
              {isPaginated ? " (Hal.)" : ""}
            </p>
            <p className="text-lg font-bold text-ink-primary font-mono tabular-nums mt-1 truncate">
              {formatRupiah(pageTotalAmount)}
            </p>
          </div>

          {status === "STAGING" ? (
            <div className="bg-pure-white border border-hairline border-l-4 border-l-gold rounded-[4px] px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted flex items-center gap-1.5">
                <CheckSquare className="w-3.5 h-3.5 text-gold" /> Dipilih
                Publikasi
              </p>
              <p className="text-xl font-bold text-[#8C6418] font-mono tabular-nums mt-1">
                {selectedIds.length}{" "}
                <span className="text-xs font-normal text-ink-muted">
                  / {MAX_PUBLISH_BATCH}
                </span>
              </p>
            </div>
          ) : (
            <div className="bg-pure-white border border-hairline border-l-4 border-l-gold rounded-[4px] px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Ditampilkan
              </p>
              <p className="text-xl font-bold text-ink-primary font-mono tabular-nums mt-1">
                {rows.length}{" "}
                <span className="text-xs font-normal text-ink-muted">
                  / {totalItems}
                </span>
              </p>
            </div>
          )}

          <div className="bg-pure-white border border-hairline border-l-4 border-l-slate-300 rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Halaman Aktif
            </p>
            <p className="text-xl font-bold text-ink-primary font-mono tabular-nums mt-1">
              {currentPage}{" "}
              <span className="text-xs font-normal text-ink-muted">
                / {totalPages}
              </span>
            </p>
          </div>
        </div>
      )}

      {/* Status Tabs & Search Toolbar */}
      <div className="bg-pure-white border border-hairline rounded-[6px] p-4 space-y-3.5 shadow-[0_1px_2px_rgba(15,37,68,0.03)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Filter status Nota Kas"
            className="flex flex-wrap items-center gap-2"
          >
            {STATUS_TABS.map((tab) => {
              const active = status === tab;
              const Icon = TAB_ICON_META[tab] || ReceiptText;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleStatusChange(tab)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[4px] border transition cursor-pointer ${
                    active
                      ? "bg-navy text-white border-navy shadow-sm"
                      : "bg-pure-white text-ink-secondary border-hairline hover:border-border-strong hover:text-ink-primary"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {getStatusLabel(tab)}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 lg:justify-end">
            <div className="relative flex-1 sm:flex-none sm:w-72">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Cari SP2D, judul, vendor..."
                aria-label="Cari Nota Kas"
                className="w-full h-10 pl-9 pr-8 bg-pure-white border border-border-strong rounded-[3px] text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-navy"
              />
              {q && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {q && (
              <Button
                type="button"
                variant="subtle"
                onClick={handleClearSearch}
                className="h-10 shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </Button>
            )}
          </div>
        </div>

        {/* Bulk Publish Action Bar (khusus STAGING saat ada item dipilih) */}
        {status === "STAGING" && selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-[4px] bg-navy/[0.04] border border-navy/15">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span className="font-semibold text-navy inline-flex items-center gap-1.5">
                <CheckSquare className="w-4 h-4 text-gold" />
                <span className="font-mono tabular-nums">
                  {selectedIds.length}
                </span>{" "}
                Nota Kas dipilih
              </span>
              {selectedOnPage.length > 0 && (
                <span className="text-ink-secondary font-mono tabular-nums">
                  {selectedOnPage.length === selectedIds.length
                    ? `Total: ${formatRupiah(selectedOnPageAmount)}`
                    : `Hal. ini: ${formatRupiah(selectedOnPageAmount)} (${selectedOnPage.length} nota)`}
                </span>
              )}
              {reachedBatchCap && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Batas maks. {MAX_PUBLISH_BATCH} ID tercapai
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="subtle"
                size="sm"
                disabled={publishMutation.isPending}
                onClick={() => setSelectedIds([])}
              >
                Kosongkan
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={publishMutation.isPending}
                onClick={() => publishMutation.mutate(selectedIds)}
              >
                {publishMutation.isPending ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Mempublikasikan...
                  </>
                ) : (
                  <>
                    <Globe className="w-3.5 h-3.5" />
                    Publikasikan ({selectedIds.length})
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 px-4 py-3 rounded-[4px] border text-xs ${
            feedback.type === "error"
              ? "bg-rose-50 border-anomaly-high/30 text-anomaly-high"
              : "bg-emerald-50 border-spent/30 text-ink-primary"
          }`}
        >
          <span className="inline-flex items-start gap-2 font-medium leading-relaxed">
            {feedback.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-anomaly-high" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-spent" />
            )}
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup pemberitahuan"
            className="text-ink-muted hover:text-ink-primary cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* States & Table */}
      {listQuery.isLoading && <EditorialSkeleton rows={5} />}
      {listQuery.isError && (
        <ErrorState error={listQuery.error} onRetry={listQuery.refetch} />
      )}
      {!listQuery.isLoading && !listQuery.isError && rows.length === 0 && (
        <EmptyState
          title={`Tidak ada Nota Kas berstatus ${getStatusLabel(status)}`}
          description={
            debouncedQ
              ? `Tidak ditemukan nota yang cocok dengan pencarian "${debouncedQ}".`
              : status === "STAGING"
                ? "Semua draf sudah diverifikasi atau belum ada Nota Kas baru yang masuk."
                : `Belum ada data Nota Kas pada tab ${getStatusLabel(status)}.`
          }
          action={
            debouncedQ ? (
              <Button
                type="button"
                variant="subtle"
                onClick={handleClearSearch}
              >
                <RotateCcw className="w-3.5 h-3.5" /> Hapus Pencarian
              </Button>
            ) : status === "STAGING" ? (
              <Link
                to="/admin/nota-kas/baru"
                className="inline-flex items-center gap-2 bg-navy text-ink-inverse text-xs font-semibold px-4 py-2 rounded-[3px] hover:bg-navy-hover transition"
              >
                <Plus className="w-4 h-4" /> Input Nota Kas Baru
              </Link>
            ) : undefined
          }
        />
      )}

      {!listQuery.isLoading && !listQuery.isError && rows.length > 0 && (
        <div className="bg-pure-white border border-hairline rounded-[6px] overflow-hidden shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
          <div className="px-4 py-2.5 border-b border-hairline bg-surface-subtle/40 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span>
              Menampilkan{" "}
              <strong className="font-mono text-ink-primary">
                {rows.length}
              </strong>{" "}
              dari{" "}
              <strong className="font-mono text-ink-primary">
                {totalItems}
              </strong>{" "}
              Nota Kas
            </span>
            {status === "STAGING" && (
              <span className="text-[11px] font-mono text-ink-muted">
                Centang hingga {MAX_PUBLISH_BATCH} ID untuk publikasi massal
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-ink-primary/20 text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/60">
                  {status === "STAGING" && (
                    <th className="py-3 px-3.5 w-10">
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        checked={allPageSelected}
                        onChange={toggleSelectAllPage}
                        aria-label="Pilih semua Nota Kas di halaman ini"
                        className="accent-navy cursor-pointer"
                      />
                    </th>
                  )}
                  <th className="py-3 px-4">SP2D / Judul</th>
                  <th className="py-3 px-4">OPD / Rekanan</th>
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {rows.map((r) => {
                  const meta = RECEIPT_STATUS_META[r.status] || {
                    label: r.status,
                    className: "bg-surface-subtle text-ink-secondary",
                  };
                  const isSelected = selectedSet.has(r.id);
                  const disableCheckbox =
                    status === "STAGING" && !isSelected && reachedBatchCap;

                  return (
                    <tr
                      key={r.id}
                      className={`transition-colors ${
                        isSelected
                          ? "bg-navy/[0.04]"
                          : "hover:bg-surface-subtle/50"
                      }`}
                    >
                      {status === "STAGING" && (
                        <td className="py-3.5 px-3.5 align-top">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={disableCheckbox}
                            onChange={() => toggleSelect(r.id)}
                            aria-label={`Pilih ${r.sp2d_number || r.title}`}
                            className="accent-navy mt-1 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                          />
                        </td>
                      )}

                      <td className="py-3.5 px-4 min-w-[220px] max-w-md align-top">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className="font-mono text-xs text-navy font-semibold">
                            {r.sp2d_number}
                          </span>
                          {r.sp2d_number && (
                            <button
                              type="button"
                              onClick={() =>
                                handleCopySp2d(r.id, r.sp2d_number)
                              }
                              title={`Salin SP2D: ${r.sp2d_number}`}
                              aria-label={`Salin nomor SP2D ${r.sp2d_number}`}
                              className="text-ink-muted hover:text-navy cursor-pointer transition shrink-0"
                            >
                              {copiedId === r.id ? (
                                <Check className="w-3 h-3 text-spent" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </div>
                        <p className="font-semibold text-ink-primary leading-snug line-clamp-2">
                          {r.title}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 text-xs align-top min-w-[180px] max-w-xs">
                        <p className="font-medium text-ink-secondary line-clamp-1">
                          {r.opd_name}
                        </p>
                        <p className="text-ink-muted line-clamp-1 mt-0.5">
                          {r.vendor_name}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 text-xs whitespace-nowrap align-top text-ink-secondary font-mono">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-ink-muted shrink-0" />
                          {formatDateID(r.transaction_date)}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-navy whitespace-nowrap align-top">
                        {formatRupiah(r.total_amount)}
                      </td>

                      <td className="py-3.5 px-4 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 text-[10.5px] font-semibold rounded-[3px] ${meta.className}`}
                        >
                          {meta.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap align-top">
                        {r.status !== "ARCHIVED" ? (
                          <div className="inline-flex items-center gap-2">
                            <Link
                              to={`/admin/nota-kas/${r.id}/edit`}
                              state={{ receipt: r }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[3px] bg-navy text-white text-xs font-semibold hover:bg-navy-hover transition"
                            >
                              <Pencil className="w-3 h-3" /> Edit
                            </Link>
                            <button
                              type="button"
                              onClick={() => openArchiveModal(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[3px] border border-anomaly-high/25 bg-pure-white text-anomaly-high text-xs font-semibold hover:bg-rose-50 transition cursor-pointer"
                            >
                              <Archive className="w-3 h-3" /> Arsip
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] font-mono text-ink-muted">
                            Diarsipkan
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!listQuery.isLoading && !listQuery.isError && rows.length > 0 && (
        <Pagination metadata={metadata} onPageChange={setPage} />
      )}

      {/* Modal Konfirmasi Arsip */}
      <Modal
        open={Boolean(archiveTarget)}
        onClose={closeArchiveModal}
        title="Arsipkan Nota Kas"
        subtitle="Data tidak dihapus permanen (soft-delete) dan tercatat pada log audit immutable."
      >
        <div className="space-y-4">
          <div className="p-3.5 rounded-[4px] bg-surface-subtle/70 border border-hairline space-y-1">
            <p className="font-mono text-xs font-semibold text-navy">
              {archiveTarget?.sp2d_number}
            </p>
            <p className="text-sm font-semibold text-ink-primary">
              {archiveTarget?.title}
            </p>
            {archiveTarget?.total_amount != null && (
              <p className="font-mono text-xs font-bold text-ink-secondary tabular-nums">
                {formatRupiah(archiveTarget.total_amount)}
              </p>
            )}
          </div>

          <Textarea
            label="Alasan Pengarsipan (opsional)"
            placeholder="Contoh: Duplikat input atau koreksi dokumen SP2D..."
            disabled={archiveMutation.isPending}
            value={archiveReason}
            onChange={(e) => setArchiveReason(e.target.value)}
            rows={3}
          />

          {archiveError && (
            <div
              role="alert"
              className="flex items-start gap-2 px-3 py-2.5 rounded-[4px] border border-anomaly-high/30 bg-rose-50 text-xs text-anomaly-high"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{archiveError}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-hairline">
            <Button
              type="button"
              variant="subtle"
              disabled={archiveMutation.isPending}
              onClick={closeArchiveModal}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={archiveMutation.isPending}
              onClick={() =>
                archiveMutation.mutate({
                  id: archiveTarget.id,
                  reason: archiveReason.trim(),
                })
              }
            >
              {archiveMutation.isPending ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Mengarsipkan...
                </>
              ) : (
                <>
                  <Archive className="w-3.5 h-3.5" />
                  Arsipkan
                </>
              )}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
