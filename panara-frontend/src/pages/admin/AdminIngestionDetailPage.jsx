import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  FileSpreadsheet,
  ReceiptText,
  Table2,
  Code2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Wand2,
  Search,
  X,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  Clock,
  Layers,
  Info,
} from "lucide-react";
import { ingestionService } from "@/services/ingestion.service";
import { INGESTION_STATUS_META } from "@/lib/constants";
import {
  formatDateTimeWIB,
  formatRupiah,
  formatRupiahCompact,
  formatPercent,
} from "@/lib/format";
import { extractApiError, safeJsonParse } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { EditorialSkeleton, ErrorState } from "@/components/ui/States";

const getAbsorptionTone = (rate) => {
  if (rate > 100) return { bar: "bg-anomaly-high", text: "text-anomaly-high" };
  if (rate >= 75) return { bar: "bg-spent", text: "text-spent" };
  if (rate >= 45) return { bar: "bg-gold", text: "text-[#8C6418]" };
  return { bar: "bg-amber-600", text: "text-amber-700" };
};

const getItemName = (item) =>
  item?.item_name || item?.name || item?.description || "Item tanpa nama";

const getItemQty = (item) => item?.quantity ?? item?.qty;

const getItemUnitPrice = (item) => item?.unit_price ?? item?.price;

const getItemTotal = (item) => {
  const direct = item?.total_price ?? item?.subtotal;
  if (direct != null && Number.isFinite(Number(direct))) return Number(direct);
  const qty = Number(getItemQty(item));
  const price = Number(getItemUnitPrice(item));
  if (Number.isFinite(qty) && Number.isFinite(price)) return qty * price;
  return null;
};

const getReceiptTotal = (receipt) => {
  if (
    receipt?.total_amount != null &&
    Number.isFinite(Number(receipt.total_amount))
  ) {
    return Number(receipt.total_amount);
  }
  const items = Array.isArray(receipt?.items) ? receipt.items : [];
  if (!items.length) return null;
  let hasAny = false;
  const sum = items.reduce((acc, item) => {
    const val = getItemTotal(item);
    if (val != null && Number.isFinite(val)) {
      hasAny = true;
      return acc + val;
    }
    return acc;
  }, 0);
  return hasAny ? sum : null;
};

const formatByteSize = (text) => {
  const bytes = new Blob([text || ""]).size;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const isPlainObject = (val) =>
  typeof val === "object" && val !== null && !Array.isArray(val);

export default function AdminIngestionDetailPage() {
  const { jobId } = useParams();
  const queryClient = useQueryClient();
  const initializedKeyRef = useRef(null);

  const [tab, setTab] = useState("table"); // 'table' | 'json'
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedReceipts, setExpandedReceipts] = useState(() => new Set());

  const [rawJsonText, setRawJsonText] = useState("");
  const [originalJsonText, setOriginalJsonText] = useState("");
  const [reviewNote, setReviewNote] = useState("");

  const [statusBanner, setStatusBanner] = useState(null); // { type: 'success' | 'error', text: string }
  const [actionError, setActionError] = useState("");
  const [confirmAction, setConfirmAction] = useState(null); // 'APPROVED' | 'REJECTED' | null

  const [copiedKey, setCopiedKey] = useState(null); // 'job' | 'json' | null

  const detailQuery = useQuery({
    queryKey: ["ingestion-job-detail", jobId],
    queryFn: () => ingestionService.getJobDetail(jobId),
    enabled: Boolean(jobId),
  });

  // Reset UI sementara saat berpindah antar jobId
  useEffect(() => {
    initializedKeyRef.current = null;
    setTab("table");
    setSearchQuery("");
    setExpandedReceipts(new Set());
    setReviewNote("");
    setStatusBanner(null);
    setActionError("");
    setConfirmAction(null);
  }, [jobId]);

  // Sinkronkan isi editor JSON hanya saat job / status berubah (aman dari background refetch)
  useEffect(() => {
    const data = detailQuery.data;
    if (!data) return;
    const formatted = JSON.stringify(data.raw_extracted_data ?? {}, null, 2);
    const syncKey = `${data.job_id}:${data.status}:${data.updated_at || ""}`;
    if (initializedKeyRef.current !== syncKey) {
      setRawJsonText(formatted);
      setOriginalJsonText(formatted);
      initializedKeyRef.current = syncKey;
    }
  }, [detailQuery.data]);

  const job = detailQuery.data;
  const isStaging = job?.status === "STAGING";
  const isJsonDirty =
    isStaging && originalJsonText !== "" && rawJsonText !== originalJsonText;

  const parsedLive = useMemo(() => {
    if (!rawJsonText.trim()) {
      return { ok: false, error: "Isi JSON tidak boleh kosong." };
    }
    return safeJsonParse(rawJsonText);
  }, [rawJsonText]);

  const isLiveJsonValidObject =
    parsedLive.ok && isPlainObject(parsedLive.value);

  // Gunakan pratinjau hasil edit JSON jika valid & sudah diubah admin
  const extracted = useMemo(() => {
    if (isJsonDirty && isLiveJsonValidObject) {
      return parsedLive.value;
    }
    return job?.raw_extracted_data || {};
  }, [isJsonDirty, isLiveJsonValidObject, parsedLive, job?.raw_extracted_data]);

  const budgets = useMemo(
    () => (Array.isArray(extracted.budgets) ? extracted.budgets : []),
    [extracted.budgets],
  );
  const receipts = useMemo(
    () => (Array.isArray(extracted.receipts) ? extracted.receipts : []),
    [extracted.receipts],
  );

  const summary = useMemo(() => {
    const totalAllocated = budgets.reduce(
      (sum, b) => sum + (Number(b.allocated_amount) || 0),
      0,
    );
    const totalSpent = budgets.reduce(
      (sum, b) => sum + (Number(b.spent_amount) || 0),
      0,
    );
    const overBudgetCount = budgets.filter(
      (b) => (Number(b.spent_amount) || 0) > (Number(b.allocated_amount) || 0),
    ).length;
    const totalItems = receipts.reduce(
      (sum, r) => sum + (Array.isArray(r.items) ? r.items.length : 0),
      0,
    );
    const totalReceiptAmount = receipts.reduce((sum, r) => {
      const val = getReceiptTotal(r);
      return sum + (val != null && Number.isFinite(val) ? val : 0);
    }, 0);
    const absorptionRate =
      totalAllocated > 0 ? (totalSpent / totalAllocated) * 100 : 0;

    return {
      totalAllocated,
      totalSpent,
      overBudgetCount,
      totalItems,
      totalReceiptAmount,
      absorptionRate,
    };
  }, [budgets, receipts]);

  const filteredBudgets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return budgets;
    return budgets.filter((b) =>
      [b.sector_code, b.sector_name, b.region_code]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [budgets, searchQuery]);

  const filteredReceipts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return receipts.map((r, originalIdx) => ({ r, originalIdx }));
    return receipts
      .map((r, originalIdx) => ({ r, originalIdx }))
      .filter(({ r }) => {
        const itemNames = Array.isArray(r.items)
          ? r.items.map((it) => getItemName(it)).join(" ")
          : "";
        return [
          r.title,
          r.sp2d_number,
          r.opd_name,
          r.vendor_name,
          r.region_code,
          r.sector_code,
          itemNames,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(q);
      });
  }, [receipts, searchQuery]);

  const statusMutation = useMutation({
    mutationFn: (payload) => ingestionService.updateJobStatus(jobId, payload),
    onSuccess: (res) => {
      setConfirmAction(null);
      setActionError("");
      setStatusBanner({
        type: "success",
        text: `Keputusan tersimpan. Status pekerjaan diperbarui menjadi ${res.status}.`,
      });
      initializedKeyRef.current = null;
      queryClient.invalidateQueries({
        queryKey: ["ingestion-job-detail", jobId],
      });
      queryClient.invalidateQueries({ queryKey: ["ingestion-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard-macro"] });
      queryClient.invalidateQueries({
        queryKey: ["admin-dashboard-anomalies"],
      });
      queryClient.invalidateQueries({ queryKey: ["admin-budgets"] });
      queryClient.invalidateQueries({ queryKey: ["admin-anomalies"] });
    },
    onError: (err) => {
      const msg = extractApiError(err).display;
      setConfirmAction(null);
      setActionError(msg);
      setStatusBanner({ type: "error", text: msg });
    },
  });

  const handleCopy = async (text, key) => {
    try {
      await navigator.clipboard.writeText(String(text || ""));
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      // Abaikan jika browser memblokir clipboard API
    }
  };

  const handleFormatJson = () => {
    if (!parsedLive.ok) {
      setActionError(`Format JSON belum valid: ${parsedLive.error}`);
      return;
    }
    setActionError("");
    setRawJsonText(JSON.stringify(parsedLive.value, null, 2));
  };

  const handleResetJson = () => {
    setRawJsonText(originalJsonText);
    setActionError("");
  };

  const toggleReceipt = (idx) => {
    setExpandedReceipts((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const expandAllReceipts = () => {
    setExpandedReceipts(new Set(receipts.map((_, i) => i)));
  };

  const collapseAllReceipts = () => {
    setExpandedReceipts(new Set());
  };

  const requestDecision = (status) => {
    setActionError("");
    setStatusBanner(null);

    if (status === "REJECTED" && reviewNote.trim().length < 5) {
      setActionError(
        "Catatan penolakan (review_note) wajib minimal 5 karakter.",
      );
      return;
    }

    if (status === "APPROVED" && isJsonDirty) {
      if (!parsedLive.ok) {
        setTab("json");
        setActionError(`Format JSON tidak valid: ${parsedLive.error}`);
        return;
      }
      if (!isPlainObject(parsedLive.value)) {
        setTab("json");
        setActionError(
          "Struktur JSON utama harus berupa objek berisi budgets dan/atau receipts.",
        );
        return;
      }
    }

    setConfirmAction(status);
  };

  const confirmDecision = () => {
    if (!confirmAction) return;
    const curatedRawData =
      confirmAction === "APPROVED" && isJsonDirty ? parsedLive.value : null;

    statusMutation.mutate({
      status: confirmAction,
      review_note: reviewNote.trim() || undefined,
      curated_raw_data: curatedRawData,
    });
  };

  const jsonLineCount = rawJsonText ? rawJsonText.split("\n").length : 0;
  const reviewNoteLen = reviewNote.trim().length;

  if (detailQuery.isLoading) return <EditorialSkeleton rows={8} />;
  if (detailQuery.isError) {
    return (
      <ErrorState error={detailQuery.error} onRetry={detailQuery.refetch} />
    );
  }

  const meta = INGESTION_STATUS_META[job.status] || {
    label: job.status,
    className: "bg-surface-subtle text-ink-secondary",
  };

  const totalExtractedCount =
    job.total_rows_extracted ?? budgets.length + receipts.length;
  const absorptionTone = getAbsorptionTone(summary.absorptionRate);
  const allExpanded =
    receipts.length > 0 && expandedReceipts.size === receipts.length;

  return (
    <div className="space-y-6 pb-8">
      {/* Back link */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/admin/ingestion"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary hover:text-navy transition"
        >
          <ArrowLeft className="w-4 h-4" /> Kembali ke Daftar Ingestion
        </Link>

        {isJsonDirty && (
          <Badge variant="warn" className="font-mono text-[11px]">
            JSON dimodifikasi (belum disimpan)
          </Badge>
        )}
      </div>

      {/* Editorial Navy Command Header */}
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
        <div className="relative p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[#F3D58D] font-mono">
                <Layers className="w-3 h-3" />
                TA {job.fiscal_year} · {job.budget_cycle}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/80 font-mono normal-case">
                <Clock className="w-3 h-3" />
                {formatDateTimeWIB(job.created_at)}
              </span>
            </div>

            <div className="flex items-center gap-2.5 min-w-0">
              <FileSpreadsheet className="w-6 h-6 text-[#F3D58D] shrink-0 hidden sm:block" />
              <h1
                className="text-xl sm:text-2xl font-bold tracking-tight text-white truncate"
                title={job.original_filename}
              >
                {job.original_filename}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => handleCopy(job.job_id, "job")}
                title="Salin Job ID"
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-[3px] bg-white/10 border border-white/15 hover:bg-white/20 text-white/90 text-[11px] font-mono transition cursor-pointer"
              >
                {copiedKey === "job" ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-300" />
                    Job ID tersalin
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    ID: {job.job_id}
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <span
              className={`px-3 py-1.5 text-xs font-bold uppercase tracking-[0.06em] rounded-[4px] ring-1 ring-white/25 ${meta.className}`}
            >
              {meta.label}
            </span>
            <Button
              type="button"
              variant="subtle"
              size="sm"
              onClick={() => detailQuery.refetch()}
              disabled={detailQuery.isFetching}
              className="bg-white/10 border-white/25 text-white hover:bg-white/20"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  detailQuery.isFetching ? "animate-spin" : ""
                }`}
              />
              Muat Ulang
            </Button>
          </div>
        </div>
      </header>

      {/* Persistent Status Banner (tetap tampil walau status sudah berubah dari STAGING) */}
      {statusBanner && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-[4px] border text-xs font-medium ${
            statusBanner.type === "error"
              ? "bg-rose-50 border-anomaly-high/30 text-anomaly-high"
              : "bg-emerald-50 border-spent/30 text-spent"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {statusBanner.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            {statusBanner.text}
          </span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            aria-label="Tutup pemberitahuan"
            className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-pure-white border border-hairline border-l-4 border-l-navy rounded-[4px] px-4 py-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            Baris Terekstrak
          </p>
          <p className="text-2xl font-bold text-navy font-mono tabular-nums mt-1">
            {totalExtractedCount}
          </p>
          <p className="text-[11px] text-ink-muted mt-0.5 font-mono">
            {budgets.length} budgets · {receipts.length} receipts
          </p>
        </div>

        <div className="bg-pure-white border border-hairline border-l-4 border-l-gold rounded-[4px] px-4 py-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            Total Pagu CSV
          </p>
          <p
            className="text-xl font-bold text-ink-primary font-mono tabular-nums mt-1"
            title={formatRupiah(summary.totalAllocated)}
          >
            {formatRupiahCompact(summary.totalAllocated)}
          </p>
          <p className="text-[11px] mt-0.5">
            {summary.overBudgetCount > 0 ? (
              <span className="text-anomaly-high font-semibold inline-flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                {summary.overBudgetCount} pos melebihi pagu
              </span>
            ) : (
              <span className="text-ink-muted font-mono">
                {budgets.length} pos anggaran
              </span>
            )}
          </p>
        </div>

        <div className="bg-pure-white border border-hairline border-l-4 border-l-spent rounded-[4px] px-4 py-3.5 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            Realisasi &amp; Serapan
          </p>
          <p
            className="text-xl font-bold text-spent font-mono tabular-nums"
            title={formatRupiah(summary.totalSpent)}
          >
            {formatRupiahCompact(summary.totalSpent)}
          </p>
          <div className="flex items-center gap-2">
            <div className="flex-1 h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
              <div
                className={`h-full rounded-full ${absorptionTone.bar}`}
                style={{
                  width: `${Math.max(0, Math.min(100, summary.absorptionRate))}%`,
                }}
              />
            </div>
            <span
              className={`text-[10.5px] font-mono font-bold shrink-0 ${absorptionTone.text}`}
            >
              {formatPercent(summary.absorptionRate)}
            </span>
          </div>
        </div>

        <div className="bg-pure-white border border-hairline border-l-4 border-l-slate-300 rounded-[4px] px-4 py-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
            Nota Kas &amp; Item
          </p>
          <p className="text-xl font-bold text-ink-primary font-mono tabular-nums mt-1">
            {summary.totalItems} item
          </p>
          <p className="text-[11px] text-ink-muted font-mono mt-0.5 truncate">
            {summary.totalReceiptAmount > 0
              ? `Nilai: ${formatRupiahCompact(summary.totalReceiptAmount)}`
              : `Dari ${receipts.length} nota`}
          </p>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-hairline pb-3">
        <div
          role="tablist"
          aria-label="Tampilan hasil ekstraksi CSV"
          className="flex flex-wrap gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "table"}
            onClick={() => setTab("table")}
            className={`px-4 py-2 rounded-[4px] text-sm font-semibold inline-flex items-center gap-2 transition cursor-pointer border ${
              tab === "table"
                ? "bg-navy text-white border-navy shadow-sm"
                : "bg-pure-white text-ink-secondary border-hairline hover:border-border-strong hover:text-ink-primary"
            }`}
          >
            <Table2 className="w-4 h-4" />
            Tabel Terbaca
            <span
              className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums ${
                tab === "table"
                  ? "bg-white/20 text-white"
                  : "bg-surface-subtle text-ink-muted"
              }`}
            >
              {budgets.length + receipts.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === "json"}
            onClick={() => setTab("json")}
            className={`px-4 py-2 rounded-[4px] text-sm font-semibold inline-flex items-center gap-2 transition cursor-pointer border ${
              tab === "json"
                ? "bg-navy text-white border-navy shadow-sm"
                : "bg-pure-white text-ink-secondary border-hairline hover:border-border-strong hover:text-ink-primary"
            }`}
          >
            <Code2 className="w-4 h-4" />
            Raw JSON Viewer / Editor
            {isJsonDirty && (
              <span
                className={`w-2 h-2 rounded-full ${
                  isLiveJsonValidObject ? "bg-[#FBBF24]" : "bg-rose-400"
                }`}
                title={
                  isLiveJsonValidObject
                    ? "JSON telah diubah"
                    : "Ada kesalahan sintaks JSON"
                }
              />
            )}
          </button>
        </div>

        {tab === "table" && (budgets.length > 0 || receipts.length > 0) && (
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari sektor, SP2D, OPD, atau item..."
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
        )}
      </div>

      {/* Content */}
      {tab === "table" ? (
        <div className="space-y-6">
          {isJsonDirty && (
            <div className="flex items-center gap-2 text-xs px-3.5 py-2.5 rounded-[4px] border border-gold/40 bg-gold-soft/45 text-ink-primary">
              <Info className="w-4 h-4 text-[#8C6418] shrink-0" />
              <span>
                {isLiveJsonValidObject
                  ? "Menampilkan pratinjau langsung dari suntingan JSON Anda. Perubahan akan dikirim saat Anda menekan Setujui (APPROVED)."
                  : "Suntingan JSON saat ini belum valid — tabel masih menampilkan data asli server. Perbaiki sintaks di tab Raw JSON."}
              </span>
            </div>
          )}

          {/* Budgets Section */}
          <section className="bg-pure-white border border-hairline rounded-[6px] overflow-hidden shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
            <div className="px-5 py-3.5 border-b border-hairline bg-surface-subtle/50 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-navy flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-gold" />
                Budgets (Pos Anggaran)
                <Badge variant="navy" className="font-mono tabular-nums">
                  {searchQuery
                    ? `${filteredBudgets.length} / ${budgets.length}`
                    : budgets.length}
                </Badge>
              </h2>
              {summary.overBudgetCount > 0 && (
                <Badge variant="danger" className="font-mono text-[11px]">
                  {summary.overBudgetCount} pos belanja &gt; pagu
                </Badge>
              )}
            </div>

            {filteredBudgets.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b border-ink-primary/70 text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/40">
                      <th className="py-2.5 px-4">Kode</th>
                      <th className="py-2.5 px-4">Sektor</th>
                      <th className="py-2.5 px-4 text-right">Disalurkan</th>
                      <th className="py-2.5 px-4 text-right">Dibelanjakan</th>
                      <th className="py-2.5 px-4 text-right">Sisa Pagu</th>
                      <th className="py-2.5 px-4 w-36">Serapan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline tabular-nums">
                    {filteredBudgets.map((b, i) => {
                      const alloc = Number(b.allocated_amount) || 0;
                      const spent = Number(b.spent_amount) || 0;
                      const rem = alloc - spent;
                      const rate = alloc > 0 ? (spent / alloc) * 100 : 0;
                      const tone = getAbsorptionTone(rate);
                      const over = spent > alloc;

                      return (
                        <tr
                          key={`${b.sector_code || "row"}-${b.region_code || ""}-${i}`}
                          className={`hover:bg-surface-subtle/50 transition-colors ${
                            over ? "bg-rose-50/40" : ""
                          }`}
                        >
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="inline-flex px-2 py-0.5 rounded-[3px] bg-navy/5 border border-navy/10 font-mono text-[11px] font-semibold text-navy">
                              {b.sector_code || "—"}
                            </span>
                            {b.region_code && (
                              <span className="ml-1.5 text-[10.5px] font-mono text-ink-muted">
                                [{b.region_code}]
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-medium text-ink-primary">
                            {b.sector_name || "—"}
                          </td>
                          <td
                            className="py-3 px-4 text-right font-mono"
                            title={formatRupiah(alloc)}
                          >
                            {formatRupiahCompact(alloc)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-medium ${
                              over ? "text-anomaly-high" : "text-spent"
                            }`}
                            title={formatRupiah(spent)}
                          >
                            {formatRupiahCompact(spent)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono ${
                              rem < 0
                                ? "text-anomaly-high font-semibold"
                                : "text-ink-secondary"
                            }`}
                            title={formatRupiah(rem)}
                          >
                            {formatRupiahCompact(rem)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-1.5 rounded-full bg-slate-200/80 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${tone.bar}`}
                                  style={{
                                    width: `${Math.max(0, Math.min(100, rate))}%`,
                                  }}
                                />
                              </div>
                              <span
                                className={`w-11 text-right font-mono text-[11px] font-semibold shrink-0 ${tone.text}`}
                              >
                                {formatPercent(rate)}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-ink-muted py-8 px-5 text-center">
                {searchQuery
                  ? `Tidak ada entri budgets cocok dengan "${searchQuery}".`
                  : "Tidak ada entri budgets pada dokumen ini."}
              </p>
            )}
          </section>

          {/* Receipts Section */}
          <section className="bg-pure-white border border-hairline rounded-[6px] overflow-hidden shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
            <div className="px-5 py-3.5 border-b border-hairline bg-surface-subtle/50 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-navy flex items-center gap-2">
                <ReceiptText className="w-4 h-4 text-gold" />
                Receipts (Nota Kas)
                <Badge variant="navy" className="font-mono tabular-nums">
                  {searchQuery
                    ? `${filteredReceipts.length} / ${receipts.length}`
                    : receipts.length}
                </Badge>
              </h2>

              {receipts.length > 0 && (
                <button
                  type="button"
                  onClick={
                    allExpanded ? collapseAllReceipts : expandAllReceipts
                  }
                  className="text-xs font-semibold text-navy hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  {allExpanded ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" /> Tutup Semua Item
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" /> Buka Semua Item
                    </>
                  )}
                </button>
              )}
            </div>

            {filteredReceipts.length > 0 ? (
              <div className="divide-y divide-hairline">
                {filteredReceipts.map(({ r, originalIdx }) => {
                  const items = Array.isArray(r.items) ? r.items : [];
                  const expanded = expandedReceipts.has(originalIdx);
                  const total = getReceiptTotal(r);

                  return (
                    <article key={`${r.sp2d_number || "rcp"}-${originalIdx}`}>
                      <button
                        type="button"
                        onClick={() => toggleReceipt(originalIdx)}
                        className="w-full text-left px-5 py-4 hover:bg-surface-subtle/50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[11px] font-bold text-ink-muted">
                              #{String(originalIdx + 1).padStart(2, "0")}
                            </span>
                            <h3 className="text-sm font-semibold text-ink-primary">
                              {r.title || "Nota tanpa judul"}
                            </h3>
                            {r.sp2d_number && (
                              <span className="px-2 py-0.5 rounded-[3px] bg-navy/5 border border-navy/10 font-mono text-[11px] text-navy font-semibold">
                                {r.sp2d_number}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-ink-secondary">
                            {r.opd_name || "—"} → {r.vendor_name || "—"}
                            {r.region_code ? ` · Wil. ${r.region_code}` : ""}
                            {r.sector_code ? ` · Sektor ${r.sector_code}` : ""}
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0 self-start sm:self-center">
                          <div className="text-left sm:text-right">
                            {total != null && (
                              <p
                                className="text-sm font-bold font-mono tabular-nums text-navy"
                                title={formatRupiah(total)}
                              >
                                {formatRupiahCompact(total)}
                              </p>
                            )}
                            <p className="text-[11px] font-mono text-ink-muted">
                              {items.length} item belanja
                            </p>
                          </div>
                          <span className="w-7 h-7 rounded-[4px] border border-hairline bg-surface-subtle flex items-center justify-center text-ink-secondary">
                            {expanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </span>
                        </div>
                      </button>

                      {expanded && (
                        <div className="px-5 pb-4 pt-1 bg-surface-subtle/35 border-t border-hairline/70">
                          {items.length > 0 ? (
                            <div className="overflow-x-auto rounded-[4px] border border-hairline bg-pure-white">
                              <table className="w-full min-w-[560px] text-xs text-left border-collapse">
                                <thead>
                                  <tr className="border-b border-hairline bg-surface-subtle/60 text-[10.5px] uppercase tracking-[0.06em] text-ink-muted">
                                    <th className="py-2 px-3">Nama Item</th>
                                    <th className="py-2 px-3 text-right">
                                      Qty / Satuan
                                    </th>
                                    <th className="py-2 px-3 text-right">
                                      Harga Satuan
                                    </th>
                                    <th className="py-2 px-3 text-right">
                                      Subtotal
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-hairline">
                                  {items.map((item, idx) => {
                                    const qty = getItemQty(item);
                                    const unit = item?.unit || "";
                                    const unitPrice = getItemUnitPrice(item);
                                    const lineTotal = getItemTotal(item);

                                    return (
                                      <tr key={idx}>
                                        <td className="py-2.5 px-3 font-medium text-ink-primary">
                                          {getItemName(item)}
                                        </td>
                                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-secondary">
                                          {qty != null ? qty : "—"}
                                          {unit ? ` ${unit}` : ""}
                                        </td>
                                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                          {unitPrice != null
                                            ? formatRupiah(unitPrice)
                                            : "—"}
                                        </td>
                                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-navy">
                                          {lineTotal != null
                                            ? formatRupiah(lineTotal)
                                            : "—"}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <p className="text-xs text-ink-muted py-2">
                              Tidak ada rincian item pada nota ini.
                            </p>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-ink-muted py-8 px-5 text-center">
                {searchQuery
                  ? `Tidak ada entri receipts cocok dengan "${searchQuery}".`
                  : "Tidak ada entri receipts pada dokumen ini."}
              </p>
            )}
          </section>
        </div>
      ) : (
        /* Raw JSON Viewer / Editor */
        <div className="bg-pure-white border border-hairline rounded-[6px] overflow-hidden shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
          <div className="px-4 py-3 border-b border-hairline bg-surface-subtle/60 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {parsedLive.ok ? (
                isPlainObject(parsedLive.value) ? (
                  <Badge variant="normal" className="font-mono text-[11px]">
                    JSON Valid
                  </Badge>
                ) : (
                  <Badge variant="danger" className="font-mono text-[11px]">
                    Akar harus objek JSON
                  </Badge>
                )
              ) : (
                <Badge variant="danger" className="font-mono text-[11px]">
                  Syntax Error
                </Badge>
              )}
              <span className="font-mono text-[11px] text-ink-muted">
                {jsonLineCount} baris · {formatByteSize(rawJsonText)}
              </span>
              {!isStaging && (
                <Badge variant="neutral" className="text-[11px]">
                  Read-Only
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isStaging && (
                <>
                  <Button
                    type="button"
                    variant="subtle"
                    size="sm"
                    onClick={handleFormatJson}
                    disabled={!parsedLive.ok}
                  >
                    <Wand2 className="w-3.5 h-3.5" /> Rapikan
                  </Button>
                  {isJsonDirty && (
                    <Button
                      type="button"
                      variant="subtle"
                      size="sm"
                      onClick={handleResetJson}
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Reset ke Asli
                    </Button>
                  )}
                </>
              )}
              <Button
                type="button"
                variant="subtle"
                size="sm"
                onClick={() => handleCopy(rawJsonText, "json")}
              >
                {copiedKey === "json" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-spent" /> Tersalin
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Salin
                  </>
                )}
              </Button>
            </div>
          </div>

          {!parsedLive.ok && (
            <div className="px-4 py-2 bg-rose-50 border-b border-anomaly-high/25 text-xs text-anomaly-high font-mono flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{parsedLive.error}</span>
            </div>
          )}

          <textarea
            value={rawJsonText}
            onChange={(e) => {
              setRawJsonText(e.target.value);
              if (actionError) setActionError("");
            }}
            readOnly={!isStaging}
            spellCheck={false}
            rows={20}
            aria-label="Editor JSON hasil ekstraksi CSV"
            className="w-full font-mono text-xs leading-relaxed bg-[#0B1B33] text-[#E2E8F0] p-4 focus:outline-none resize-y selection:bg-gold/40 selection:text-white"
          />

          <div className="px-4 py-2.5 bg-surface-subtle/50 border-t border-hairline text-[11px] text-ink-muted">
            {isStaging
              ? "Anda dapat mengoreksi nilai JSON sebelum menyetujui. Perubahan tetap terkirim meski Anda kembali ke tab Tabel Terbaca."
              : "Mode baca saja karena status pekerjaan sudah bukan STAGING."}
          </div>
        </div>
      )}

      {/* Decision Section (STAGING) / Review Summary (!STAGING) */}
      {isStaging ? (
        <section className="bg-pure-white border border-hairline border-t-4 border-t-navy rounded-[6px] p-5 sm:p-6 space-y-4 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink-primary">
                Keputusan Tinjauan Admin
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                {isJsonDirty
                  ? "Data yang akan disetujui menggunakan JSON hasil suntingan Anda."
                  : "Data akan diproses sesuai hasil ekstraksi asli dari berkas CSV."}
              </p>
            </div>
            {isJsonDirty && (
              <Badge variant="warn" className="font-mono text-[11px]">
                Curated JSON aktif
              </Badge>
            )}
          </div>

          <div className="space-y-1">
            <Textarea
              label="Catatan Review (wajib min. 5 karakter jika menolak)"
              placeholder="Contoh: Seluruh nominal anggaran sesuai DPA, atau jelaskan alasan penolakan jika ada ketidaksesuaian..."
              value={reviewNote}
              onChange={(e) => {
                setReviewNote(e.target.value);
                if (actionError) setActionError("");
              }}
              rows={3}
            />
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span
                className={reviewNoteLen >= 5 ? "text-spent" : "text-ink-muted"}
              >
                {reviewNoteLen >= 5
                  ? "Syarat catatan penolakan terpenuhi"
                  : "Opsional untuk Setujui · min. 5 karakter untuk Tolak"}
              </span>
              <span className="text-ink-muted">{reviewNoteLen} karakter</span>
            </div>
          </div>

          {actionError && (
            <p className="text-xs text-anomaly-high flex items-start gap-1.5 bg-rose-50 border border-anomaly-high/25 px-3 py-2 rounded-[3px]">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{actionError}</span>
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <Button
              type="button"
              variant="danger"
              disabled={statusMutation.isPending}
              onClick={() => requestDecision("REJECTED")}
            >
              <XCircle className="w-4 h-4" /> Tolak (REJECTED)
            </Button>
            <Button
              type="button"
              disabled={statusMutation.isPending}
              onClick={() => requestDecision("APPROVED")}
            >
              <CheckCircle2 className="w-4 h-4" /> Setujui (APPROVED)
            </Button>
          </div>
        </section>
      ) : (
        <section className="bg-surface-subtle/60 border border-hairline rounded-[6px] p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-ink-primary flex items-center gap-2">
              <Info className="w-4 h-4 text-navy" />
              Status Tinjauan Final: {meta.label}
            </h2>
            <p className="text-xs text-ink-secondary leading-relaxed">
              {job.review_note
                ? `Catatan review: "${job.review_note}"`
                : "Pekerjaan ini sudah tidak berada pada status STAGING dan bersifat baca saja."}
            </p>
          </div>
          {job.reviewed_at && (
            <span className="text-[11px] font-mono text-ink-muted whitespace-nowrap">
              {formatDateTimeWIB(job.reviewed_at)}
            </span>
          )}
        </section>
      )}

      {/* Confirmation Modal */}
      <Modal
        open={Boolean(confirmAction)}
        onClose={() => {
          if (!statusMutation.isPending) setConfirmAction(null);
        }}
        title={
          confirmAction === "APPROVED"
            ? "Konfirmasi Persetujuan Ingestion"
            : "Konfirmasi Penolakan Ingestion"
        }
        subtitle={`Berkas: ${job.original_filename}`}
      >
        <div className="space-y-4">
          <div
            className={`p-3.5 rounded-[4px] border text-xs leading-relaxed ${
              confirmAction === "APPROVED"
                ? "bg-emerald-50/70 border-spent/30 text-ink-primary"
                : "bg-rose-50/70 border-anomaly-high/30 text-ink-primary"
            }`}
          >
            {confirmAction === "APPROVED" ? (
              <>
                Pekerjaan ini akan ditandai{" "}
                <strong className="font-mono">APPROVED</strong> dengan{" "}
                <strong className="font-mono">{budgets.length}</strong> entri
                budgets dan{" "}
                <strong className="font-mono">{receipts.length}</strong> entri
                receipts.{" "}
                {isJsonDirty && (
                  <span className="font-semibold text-[#8C6418]">
                    Payload JSON hasil suntingan Anda (curated_raw_data) akan
                    dikirim.
                  </span>
                )}
              </>
            ) : (
              <>
                Pekerjaan ini akan ditandai{" "}
                <strong className="font-mono">REJECTED</strong> dan tidak akan
                diproses ke data produksi.
              </>
            )}
          </div>

          {reviewNote.trim() && (
            <div className="p-3 rounded-[4px] bg-surface-subtle border border-hairline text-xs">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1">
                Catatan Review
              </p>
              <p className="text-ink-primary">{reviewNote.trim()}</p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="subtle"
              disabled={statusMutation.isPending}
              onClick={() => setConfirmAction(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant={confirmAction === "REJECTED" ? "danger" : undefined}
              disabled={statusMutation.isPending}
              onClick={confirmDecision}
            >
              {statusMutation.isPending
                ? "Memproses..."
                : confirmAction === "APPROVED"
                  ? "Ya, Setujui Sekarang"
                  : "Ya, Tolak Berkas"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
