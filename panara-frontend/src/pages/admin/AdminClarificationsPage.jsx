import React, { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ShieldAlert,
  MessageSquareWarning,
  Search,
  RefreshCw,
  RotateCcw,
  ArrowUpDown,
  FileText,
  Upload,
  X,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Info,
  ShieldCheck,
} from "lucide-react";
import { useRegionScope } from "@/hooks/useRegionScope";
import { receiptService } from "@/services/receipt.service";
import { feedbackService } from "@/services/feedback.service";
import { formatRupiah, formatPercent } from "@/lib/format";
import { extractApiError } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

const MAX_PDF_SIZE = 20 * 1024 * 1024; // 20 MB
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const formatFileSize = (bytes) => {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
};

const shortenId = (value) => {
  const s = String(value || "").trim();
  if (s.length <= 13) return s;
  return `${s.slice(0, 8)}…${s.slice(-4)}`;
};

const getPriceDiff = (item) =>
  (Number(item.unit_price) || 0) - (Number(item.benchmark_price) || 0);

const getDeviationTone = (pct) => {
  const val = Number(pct) || 0;
  if (val >= 50) return { bar: "bg-anomaly-high", text: "text-anomaly-high" };
  if (val >= 25) return { bar: "bg-amber-600", text: "text-amber-700" };
  return { bar: "bg-gold", text: "text-[#8C6418]" };
};

export default function AdminClarificationsPage() {
  const { regionCode, levelLabel } = useRegionScope();
  const queryClient = useQueryClient();
  const fileInputRef = useRef(null);

  const [tab, setTab] = useState("anomalies"); // 'anomalies' | 'moderation'
  const [searchQuery, setSearchQuery] = useState("");
  const [sortOption, setSortOption] = useState("deviation:desc");
  const [copiedId, setCopiedId] = useState(null);

  const [statusBanner, setStatusBanner] = useState(null); // { type: 'success' | 'error', text: string } | null

  // State modal klarifikasi resmi
  const [clarifyTarget, setClarifyTarget] = useState(null);
  const [statement, setStatement] = useState("");
  const [pdfFile, setPdfFile] = useState(null);
  const [pdfError, setPdfError] = useState("");
  const [markClarified, setMarkClarified] = useState(true);
  const [clarifyError, setClarifyError] = useState("");

  // Moderasi manual berbasis UUID (celah API Contract #4)
  const [feedbackIdInput, setFeedbackIdInput] = useState("");
  const [modReason, setModReason] = useState("");
  const [modError, setModError] = useState("");

  const anomaliesQuery = useQuery({
    queryKey: ["admin-anomalies", regionCode],
    queryFn: () =>
      receiptService.listPriceAnomalies({ region_code: regionCode, limit: 30 }),
    enabled: Boolean(regionCode),
  });

  const anomalies = anomaliesQuery.data?.data || [];
  const totalAnomalies =
    anomaliesQuery.data?.metadata?.total_items ?? anomalies.length;
  const isTruncated = totalAnomalies > anomalies.length;

  const summary = useMemo(() => {
    if (!anomalies.length) {
      return { maxDev: 0, avgDev: 0, uniqueOpds: 0 };
    }
    const devs = anomalies.map((a) =>
      Math.max(0, Number(a.deviation_pct) || 0),
    );
    const maxDev = Math.max(...devs);
    const avgDev = devs.reduce((sum, d) => sum + d, 0) / devs.length;
    const uniqueOpds = new Set(anomalies.map((a) => a.opd_name).filter(Boolean))
      .size;
    return { maxDev, avgDev, uniqueOpds };
  }, [anomalies]);

  const processedAnomalies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? anomalies.filter((item) => {
          const hay = [item.item_name, item.opd_name, item.receipt_id]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return hay.includes(q);
        })
      : anomalies;

    const [field, dir] = sortOption.split(":");
    const mult = dir === "asc" ? 1 : -1;

    return [...filtered].sort((a, b) => {
      if (field === "deviation") {
        return (
          ((Number(a.deviation_pct) || 0) - (Number(b.deviation_pct) || 0)) *
          mult
        );
      }
      if (field === "diff") {
        return (getPriceDiff(a) - getPriceDiff(b)) * mult;
      }
      if (field === "price") {
        return (
          ((Number(a.unit_price) || 0) - (Number(b.unit_price) || 0)) * mult
        );
      }
      if (field === "name") {
        return (
          String(a.item_name || "").localeCompare(
            String(b.item_name || ""),
            "id",
          ) * mult
        );
      }
      return 0;
    });
  }, [anomalies, searchQuery, sortOption]);

  const resetClarifyState = () => {
    setClarifyTarget(null);
    setStatement("");
    setPdfFile(null);
    setPdfError("");
    setMarkClarified(true);
    setClarifyError("");
  };

  const clarifyMutation = useMutation({
    mutationFn: () =>
      feedbackService.createOfficialClarification(clarifyTarget.receipt_id, {
        statement: statement.trim(),
        markItemsClarified: markClarified,
        attachment: pdfFile || undefined,
      }),
    onSuccess: () => {
      const itemName = clarifyTarget?.item_name || "item anomali";
      resetClarifyState();
      setStatusBanner({
        type: "success",
        text: `Klarifikasi resmi untuk "${itemName}" berhasil diterbitkan.`,
      });
      queryClient.invalidateQueries({ queryKey: ["admin-anomalies"] });
      queryClient.invalidateQueries({
        queryKey: ["admin-dashboard-anomalies"],
      });
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard-macro"] });
    },
    onError: (err) => setClarifyError(extractApiError(err).display),
  });

  const modMutation = useMutation({
    mutationFn: ({ id, reason }) =>
      feedbackService.moderateFeedback(id, {
        status: "HIDDEN_MODERATION",
        moderation_reason: reason,
      }),
    onSuccess: (_res, vars) => {
      setFeedbackIdInput("");
      setModReason("");
      setModError("");
      setStatusBanner({
        type: "success",
        text: `Feedback (${shortenId(vars.id)}) berhasil disembunyikan (HIDDEN_MODERATION).`,
      });
    },
    onError: (err) => setModError(extractApiError(err).display),
  });

  const openClarifyModal = (item) => {
    setStatusBanner(null);
    setStatement("");
    setPdfFile(null);
    setPdfError("");
    setMarkClarified(true);
    setClarifyError("");
    clarifyMutation.reset();
    setClarifyTarget(item);
  };

  const closeClarifyModal = () => {
    if (clarifyMutation.isPending) return;
    clarifyMutation.reset();
    resetClarifyState();
  };

  const handleTabChange = (nextTab) => {
    setTab(nextTab);
    setStatusBanner(null);
  };

  const handlePdfChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setClarifyError("");
    const isPdf =
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf");

    if (!isPdf) {
      setPdfError("Lampiran harus berformat dokumen PDF (.pdf).");
      return;
    }
    if (file.size > MAX_PDF_SIZE) {
      setPdfError("Ukuran file PDF maksimal 20 MB.");
      return;
    }

    setPdfError("");
    setPdfFile(file);
  };

  const handleClarifySubmit = (e) => {
    e.preventDefault();
    setClarifyError("");

    if (!clarifyTarget?.receipt_id) {
      setClarifyError("ID Nota Kas target tidak ditemukan.");
      return;
    }
    if (statement.trim().length < 10) {
      setClarifyError("Pernyataan resmi minimal terdiri dari 10 karakter.");
      return;
    }
    if (pdfError) return;

    clarifyMutation.mutate();
  };

  const handleModSubmit = (e) => {
    e.preventDefault();
    setModError("");
    setStatusBanner(null);

    const cleanId = feedbackIdInput.trim();
    const cleanReason = modReason.trim();

    if (!UUID_REGEX.test(cleanId)) {
      setModError(
        "Format UUID tidak valid. Pastikan formatnya 8-4-4-4-12 karakter heksadesimal.",
      );
      return;
    }
    if (cleanReason.length < 10) {
      setModError("Alasan moderasi minimal terdiri dari 10 karakter.");
      return;
    }

    modMutation.mutate({ id: cleanId, reason: cleanReason });
  };

  const handleCopyId = async (id) => {
    try {
      await navigator.clipboard.writeText(String(id));
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1500);
    } catch {
      // Abaikan jika browser memblokir clipboard API
    }
  };

  const statementLen = statement.trim().length;
  const modReasonLen = modReason.trim().length;
  const trimmedFeedbackId = feedbackIdInput.trim();
  const hasInvalidUuidTyped =
    trimmedFeedbackId.length > 0 && !UUID_REGEX.test(trimmedFeedbackId);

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
        <div className="relative px-6 py-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[#F3D58D]">
                <ShieldCheck className="w-3 h-3" />
                {levelLabel ? `${levelLabel} · ` : ""}Kode {regionCode}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/75 font-mono tabular-nums">
                {totalAnomalies} item deviasi terbuka
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Klarifikasi Resmi &amp; Moderasi
            </h1>
            <p className="text-xs sm:text-sm text-white/80 max-w-2xl">
              Tindak lanjuti item belanja berdeviasi tinggi dengan pernyataan
              resmi instansi atau kelola moderasi masukan warga.
            </p>
          </div>

          {tab === "anomalies" && (
            <Button
              type="button"
              variant="subtle"
              size="sm"
              onClick={() => anomaliesQuery.refetch()}
              disabled={anomaliesQuery.isFetching}
              className="bg-white/10 border-white/25 text-white hover:bg-white/20 shrink-0 self-start sm:self-end"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  anomaliesQuery.isFetching ? "animate-spin" : ""
                }`}
              />
              {anomaliesQuery.isFetching ? "Memuat..." : "Muat Ulang"}
            </Button>
          )}
        </div>
      </header>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Navigasi Klarifikasi dan Moderasi"
        className="flex flex-wrap gap-2 border-b border-hairline pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "anomalies"}
          onClick={() => handleTabChange("anomalies")}
          className={`px-4 py-2 rounded-[4px] text-sm font-semibold inline-flex items-center gap-2 transition cursor-pointer border ${
            tab === "anomalies"
              ? "bg-navy text-white border-navy shadow-sm"
              : "bg-pure-white text-ink-secondary border-hairline hover:border-border-strong hover:text-ink-primary"
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          Antrean Deviasi Tinggi
          <span
            className={`px-1.5 py-0.5 rounded-full text-[11px] font-mono tabular-nums ${
              tab === "anomalies"
                ? "bg-white/20 text-white"
                : totalAnomalies > 0
                  ? "bg-rose-100 text-anomaly-high"
                  : "bg-surface-subtle text-ink-muted"
            }`}
          >
            {totalAnomalies}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === "moderation"}
          onClick={() => handleTabChange("moderation")}
          className={`px-4 py-2 rounded-[4px] text-sm font-semibold inline-flex items-center gap-2 transition cursor-pointer border ${
            tab === "moderation"
              ? "bg-navy text-white border-navy shadow-sm"
              : "bg-pure-white text-ink-secondary border-hairline hover:border-border-strong hover:text-ink-primary"
          }`}
        >
          <MessageSquareWarning className="w-4 h-4" />
          Moderasi Feedback
        </button>
      </div>

      {/* Feedback Banner (Sukses / Error Global) */}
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

      {tab === "anomalies" ? (
        <div className="space-y-5">
          {/* Summary Strip */}
          {!anomaliesQuery.isLoading &&
            !anomaliesQuery.isError &&
            anomalies.length > 0 && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-pure-white border border-hairline border-l-4 border-l-navy rounded-[4px] px-4 py-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                    Antrean Terbuka
                  </p>
                  <p className="text-xl font-bold text-navy font-mono tabular-nums mt-1">
                    {totalAnomalies}
                  </p>
                </div>
                <div className="bg-pure-white border border-hairline border-l-4 border-l-anomaly-high rounded-[4px] px-4 py-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                    Deviasi Tertinggi{isTruncated ? " (30 Teratas)" : ""}
                  </p>
                  <p className="text-xl font-bold text-anomaly-high font-mono tabular-nums mt-1">
                    +{formatPercent(summary.maxDev)}
                  </p>
                </div>
                <div className="bg-pure-white border border-hairline border-l-4 border-l-gold rounded-[4px] px-4 py-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                    Rata-rata Deviasi{isTruncated ? " (30 Teratas)" : ""}
                  </p>
                  <p className="text-xl font-bold text-ink-primary font-mono tabular-nums mt-1">
                    +{formatPercent(summary.avgDev)}
                  </p>
                </div>
                <div className="bg-pure-white border border-hairline border-l-4 border-l-slate-300 rounded-[4px] px-4 py-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                    OPD Terdampak{isTruncated ? " (30 Teratas)" : ""}
                  </p>
                  <p className="text-xl font-bold text-ink-primary font-mono tabular-nums mt-1">
                    {summary.uniqueOpds}
                  </p>
                </div>
              </div>
            )}

          {/* Filter & Sort Toolbar (sejajar h-10) */}
          {!anomaliesQuery.isLoading &&
            !anomaliesQuery.isError &&
            anomalies.length > 0 && (
              <div className="bg-pure-white border border-hairline rounded-[6px] p-4 flex flex-nowrap items-end gap-3">
                <div className="flex-1 min-w-0">
                  <label
                    htmlFor="anomaly-search"
                    className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
                  >
                    Cari Item / OPD / ID Nota
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="anomaly-search"
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Ketik nama barang, dinas, atau ID nota..."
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
                </div>

                <div className="w-48 shrink-0">
                  <label
                    htmlFor="anomaly-sort"
                    className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
                  >
                    <ArrowUpDown className="w-3 h-3" /> Urutkan
                  </label>
                  <select
                    id="anomaly-sort"
                    value={sortOption}
                    onChange={(e) => setSortOption(e.target.value)}
                    className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm text-ink-primary focus:outline-none focus:border-navy"
                  >
                    <option value="deviation:desc">Deviasi Tertinggi</option>
                    <option value="diff:desc">Selisih Rp Terbesar</option>
                    <option value="price:desc">Harga Satuan Tertinggi</option>
                    <option value="name:asc">Nama Item (A–Z)</option>
                  </select>
                </div>

                {searchQuery && (
                  <Button
                    type="button"
                    variant="subtle"
                    onClick={() => setSearchQuery("")}
                    className="h-10 shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset
                  </Button>
                )}
              </div>
            )}

          {anomaliesQuery.isLoading && <EditorialSkeleton rows={5} />}
          {anomaliesQuery.isError && (
            <ErrorState
              error={anomaliesQuery.error}
              onRetry={anomaliesQuery.refetch}
            />
          )}
          {!anomaliesQuery.isLoading &&
            !anomaliesQuery.isError &&
            anomalies.length === 0 && (
              <EmptyState
                title="Tidak ada item deviasi tinggi menunggu klarifikasi"
                description="Seluruh item belanja wilayah ini berada dalam rentang wajar atau sudah diklarifikasi."
              />
            )}

          {!anomaliesQuery.isLoading &&
            !anomaliesQuery.isError &&
            anomalies.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted px-1">
                  <span>
                    Menampilkan{" "}
                    <strong className="font-mono text-ink-primary">
                      {processedAnomalies.length}
                    </strong>{" "}
                    dari{" "}
                    <strong className="font-mono text-ink-primary">
                      {totalAnomalies}
                    </strong>{" "}
                    item deviasi tinggi
                    {isTruncated ? " (batas 30 item termuat)" : ""}
                  </span>
                </div>

                {processedAnomalies.length === 0 ? (
                  <div className="bg-pure-white border border-hairline rounded-[6px] py-12 px-4 text-center">
                    <p className="text-sm font-semibold text-ink-primary">
                      Item &ldquo;{searchQuery}&rdquo; tidak ditemukan
                    </p>
                    <p className="text-xs text-ink-muted mt-1">
                      Coba kata kunci nama barang, OPD, atau ID nota lain.
                    </p>
                    <Button
                      type="button"
                      variant="subtle"
                      size="sm"
                      onClick={() => setSearchQuery("")}
                      className="mt-3"
                    >
                      Hapus Pencarian
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {processedAnomalies.map((item, idx) => {
                      const dev = Math.max(0, Number(item.deviation_pct) || 0);
                      const diff = getPriceDiff(item);
                      const tone = getDeviationTone(dev);
                      const barWidth =
                        summary.maxDev > 0
                          ? Math.min(
                              100,
                              Math.max(8, (dev / summary.maxDev) * 100),
                            )
                          : 0;

                      return (
                        <article
                          key={item.item_id}
                          className="bg-pure-white border border-hairline rounded-[6px] p-4 sm:p-5 hover:border-border-strong transition shadow-[0_1px_2px_rgba(15,37,68,0.03)] space-y-3.5"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                            <div className="flex items-start gap-3 min-w-0">
                              <span className="mt-0.5 w-7 h-7 rounded-[4px] bg-navy/5 border border-navy/10 text-navy text-xs font-mono font-bold flex items-center justify-center shrink-0">
                                {String(idx + 1).padStart(2, "0")}
                              </span>

                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-sm sm:text-base font-bold text-ink-primary">
                                    {item.item_name}
                                  </h3>
                                  <Badge
                                    variant="danger"
                                    className="font-mono tabular-nums"
                                  >
                                    +{formatPercent(item.deviation_pct)}
                                  </Badge>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-secondary">
                                  <span className="font-medium">
                                    {item.opd_name || "OPD tidak tercantum"}
                                  </span>
                                  {item.receipt_id && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCopyId(item.receipt_id)
                                      }
                                      title={`Salin UUID Nota Kas: ${item.receipt_id}`}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-surface-subtle border border-hairline font-mono text-[11px] text-ink-muted hover:text-navy hover:border-navy/30 cursor-pointer"
                                    >
                                      {copiedId === item.receipt_id ? (
                                        <>
                                          <Check className="w-3 h-3 text-spent" />
                                          Tersalin
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="w-3 h-3" />
                                          Nota {shortenId(item.receipt_id)}
                                        </>
                                      )}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                            <Button
                              type="button"
                              size="sm"
                              onClick={() => openClarifyModal(item)}
                              className="shrink-0 self-start lg:self-center"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              Terbitkan Klarifikasi
                            </Button>
                          </div>

                          {/* Perbandingan Harga & Bar Deviasi */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-[4px] bg-surface-subtle/60 border border-hairline">
                            <div>
                              <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                                Harga Satuan Tercatat
                              </p>
                              <p className="text-sm font-bold font-mono tabular-nums text-ink-primary mt-0.5">
                                {formatRupiah(item.unit_price)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                                Harga Patokan
                              </p>
                              <p className="text-sm font-semibold font-mono tabular-nums text-ink-secondary mt-0.5">
                                {formatRupiah(item.benchmark_price)}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                                Selisih Harga
                              </p>
                              <p
                                className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                                  diff > 0
                                    ? "text-anomaly-high"
                                    : "text-ink-primary"
                                }`}
                              >
                                {diff > 0 ? "+" : ""}
                                {formatRupiah(diff)}
                              </p>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted">
                              <span>Skala deviasi relatif terhadap daftar</span>
                              <span className={`font-semibold ${tone.text}`}>
                                +{formatPercent(dev)}
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-rose-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${tone.bar}`}
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleModSubmit}
            className="lg:col-span-7 bg-pure-white border border-hairline rounded-[6px] p-6 space-y-5 shadow-[0_1px_2px_rgba(15,37,68,0.04)]"
          >
            <div className="border-b border-hairline pb-3">
              <h2 className="text-base font-bold text-ink-primary flex items-center gap-2">
                <MessageSquareWarning className="w-4 h-4 text-anomaly-high" />
                Sembunyikan Masukan via UUID
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Status masukan akan diubah menjadi{" "}
                <code className="font-mono text-ink-secondary">
                  HIDDEN_MODERATION
                </code>{" "}
                dan tercatat otomatis di log audit immutable.
              </p>
            </div>

            <div className="space-y-1">
              <Input
                label="UUID Feedback"
                required
                placeholder="00000000-0000-0000-0000-000000000000"
                value={feedbackIdInput}
                onChange={(e) => {
                  setFeedbackIdInput(e.target.value);
                  if (modError) setModError("");
                }}
                className="font-mono text-xs"
              />
              {hasInvalidUuidTyped && (
                <p className="text-[11px] text-amber-700">
                  Format UUID belum lengkap (pola 8-4-4-4-12 karakter).
                </p>
              )}
            </div>

            <div className="space-y-1">
              <Textarea
                label="Alasan Moderasi (min. 10 karakter)"
                required
                placeholder="Contoh: Komentar memuat data pribadi yang melanggar UU PDP."
                value={modReason}
                onChange={(e) => {
                  setModReason(e.target.value);
                  if (modError) setModError("");
                }}
                rows={4}
              />
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span
                  className={
                    modReasonLen >= 10 ? "text-spent" : "text-ink-muted"
                  }
                >
                  {modReasonLen >= 10
                    ? "Panjang alasan terpenuhi"
                    : "Minimal 10 karakter"}
                </span>
                <span className="text-ink-muted">{modReasonLen} karakter</span>
              </div>
            </div>

            {modError && (
              <p className="text-xs text-anomaly-high flex items-start gap-1.5 bg-rose-50 border border-anomaly-high/25 px-3 py-2 rounded-[3px]">
                <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>{modError}</span>
              </p>
            )}

            <div className="flex justify-end">
              <Button
                type="submit"
                variant="danger"
                disabled={
                  !UUID_REGEX.test(trimmedFeedbackId) ||
                  modReasonLen < 10 ||
                  modMutation.isPending
                }
              >
                {modMutation.isPending
                  ? "Memproses..."
                  : "Sembunyikan Feedback"}
              </Button>
            </div>
          </form>

          <aside className="lg:col-span-5 bg-surface-subtle/70 border border-hairline rounded-[6px] p-5 space-y-4">
            <div className="flex items-start gap-2.5">
              <Info className="w-4 h-4 text-navy mt-0.5 shrink-0" />
              <div className="space-y-1.5 text-xs text-ink-secondary leading-relaxed">
                <h3 className="text-sm font-bold text-ink-primary">
                  Alur Moderasi Saat Ini
                </h3>
                <p>
                  Karena API contract belum menyediakan daftar moderasi global (
                  <code className="font-mono text-[11px] bg-pure-white px-1 py-0.5 rounded-[2px] border border-hairline">
                    GET /api/v1/admin/feedbacks
                  </code>
                  ), moderasi dapat dilakukan lewat dua jalur:
                </p>
              </div>
            </div>

            <ol className="space-y-2.5 text-xs text-ink-secondary list-decimal list-inside">
              <li>
                <strong>Inline di halaman publik:</strong> buka halaman detail
                Nota Kas atau Berita wilayah Anda, lalu klik tombol{" "}
                <em>Sembunyikan (Moderasi)</em> langsung pada komentar warga.
              </li>
              <li>
                <strong>Manual via UUID:</strong> tempel UUID masukan warga pada
                formulir di samping jika ID diperoleh dari laporan/log.
              </li>
            </ol>

            <div className="pt-3 border-t border-hairline text-[11px] text-ink-muted">
              Alasan moderasi wajib objektif dan tersimpan permanen di Log Audit
              Immutable untuk transparansi publik.
            </div>
          </aside>
        </div>
      )}

      {/* Modal Klarifikasi Resmi */}
      <Modal
        open={Boolean(clarifyTarget)}
        onClose={closeClarifyModal}
        title="Terbitkan Klarifikasi Resmi"
        subtitle="Lampiran PDF (maks. 20 MB) otomatis dipindai untuk penyamaran data pribadi (UU PDP)."
      >
        <form onSubmit={handleClarifySubmit} className="space-y-4">
          {clarifyTarget && (
            <div className="p-3.5 rounded-[4px] bg-surface-subtle/80 border border-hairline space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink-primary">
                    {clarifyTarget.item_name}
                  </p>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    {clarifyTarget.opd_name}
                  </p>
                </div>
                <Badge
                  variant="danger"
                  className="font-mono tabular-nums shrink-0"
                >
                  +{formatPercent(clarifyTarget.deviation_pct)}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-ink-muted pt-1.5 border-t border-hairline">
                <span>Harga: {formatRupiah(clarifyTarget.unit_price)}</span>
                <span>
                  Patokan: {formatRupiah(clarifyTarget.benchmark_price)}
                </span>
              </div>
            </div>
          )}

          <div className="space-y-1">
            <Textarea
              label="Pernyataan Resmi Instansi (min. 10 karakter)"
              placeholder="Jelaskan dasar penentuan harga, spesifikasi teknis, kondisi geografis, atau hasil verifikasi lapangan..."
              value={statement}
              onChange={(e) => {
                setStatement(e.target.value);
                if (clarifyError) setClarifyError("");
              }}
              rows={4}
            />
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span
                className={statementLen >= 10 ? "text-spent" : "text-ink-muted"}
              >
                {statementLen >= 10
                  ? "Panjang pernyataan terpenuhi"
                  : "Minimal 10 karakter"}
              </span>
              <span className="text-ink-muted">{statementLen} karakter</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-secondary">
              Lampiran PDF Bukti (opsional, maks. 20 MB)
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={handlePdfChange}
              className="hidden"
            />
            {pdfFile ? (
              <div className="flex items-center justify-between gap-3 p-3 rounded-[4px] border border-navy/25 bg-navy/5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 text-navy shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink-primary truncate">
                      {pdfFile.name}
                    </p>
                    <p className="text-[11px] font-mono text-ink-muted">
                      {formatFileSize(pdfFile.size)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPdfFile(null);
                    setPdfError("");
                  }}
                  disabled={clarifyMutation.isPending}
                  aria-label="Hapus lampiran PDF"
                  className="text-ink-muted hover:text-anomaly-high cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={clarifyMutation.isPending}
                className="w-full p-4 rounded-[4px] border border-dashed border-border-strong bg-surface-subtle/50 hover:bg-surface-subtle hover:border-navy/40 transition flex flex-col items-center justify-center gap-1 text-center cursor-pointer"
              >
                <Upload className="w-4 h-4 text-navy" />
                <span className="text-xs font-semibold text-ink-primary">
                  Pilih dokumen bukti (.pdf)
                </span>
                <span className="text-[11px] text-ink-muted">
                  Maksimal 20 MB · dipindai otomatis sesuai UU PDP
                </span>
              </button>
            )}
            {pdfError && (
              <p className="text-xs text-anomaly-high">{pdfError}</p>
            )}
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-[4px] border border-hairline bg-surface-subtle/40 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={markClarified}
              onChange={(e) => setMarkClarified(e.target.checked)}
              className="accent-navy mt-0.5 shrink-0"
            />
            <span className="text-ink-secondary">
              Ubah status item anomali menjadi{" "}
              <strong className="font-mono text-ink-primary">CLARIFIED</strong>{" "}
              setelah pernyataan diterbitkan.
            </span>
          </label>

          {clarifyError && (
            <p className="text-xs text-anomaly-high flex items-start gap-1.5 bg-rose-50 border border-anomaly-high/25 px-3 py-2 rounded-[3px]">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{clarifyError}</span>
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="subtle"
              onClick={closeClarifyModal}
              disabled={clarifyMutation.isPending}
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={
                statementLen < 10 ||
                Boolean(pdfError) ||
                clarifyMutation.isPending
              }
            >
              {clarifyMutation.isPending ? "Menerbitkan..." : "Terbitkan"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
