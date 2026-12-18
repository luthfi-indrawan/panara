import React, { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  UploadCloud,
  Download,
  Clock,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  X,
  Search,
  RefreshCw,
  RotateCcw,
  ArrowRight,
  Layers,
  Copy,
  Check,
  Loader2,
  Trash2,
} from "lucide-react";
import { ingestionService } from "@/services/ingestion.service";
import {
  FISCAL_YEARS,
  BUDGET_CYCLES,
  INGESTION_STATUS_META,
} from "@/lib/constants";
import { formatDateTimeWIB } from "@/lib/format";
import { extractApiError } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

const MAX_BYTES = 50 * 1024 * 1024; // 50 MB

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

export default function AdminIngestionPage() {
  const queryClient = useQueryClient();
  const fileInputRef = useRef(null);

  const [fiscalYear, setFiscalYear] = useState(2026);
  const [budgetCycle, setBudgetCycle] = useState("MURNI");
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);

  const [uploadError, setUploadError] = useState("");
  const [uploadResult, setUploadResult] = useState(null); // { text, jobId } | null

  const [statusFilter, setStatusFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [copiedId, setCopiedId] = useState(null);

  const jobsQuery = useQuery({
    queryKey: ["ingestion-jobs", statusFilter, page],
    queryFn: () =>
      ingestionService.listJobs({
        ...(statusFilter ? { status: statusFilter } : {}),
        page,
        limit: 15,
      }),
  });

  const uploadMutation = useMutation({
    mutationFn: () =>
      ingestionService.uploadCsv({ file, fiscalYear, budgetCycle }),
    onSuccess: (res) => {
      setUploadResult({
        text: `Berhasil diunggah: ${res.original_filename} (${res.total_rows_extracted} baris, status ${res.status}).`,
        jobId: res.job_id || null,
      });
      setUploadError("");
      setFile(null);
      setPage(1);
      queryClient.invalidateQueries({ queryKey: ["ingestion-jobs"] });
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard-jobs"] });
    },
    onError: (err) => {
      setUploadError(extractApiError(err).display);
      setUploadResult(null);
    },
  });

  const validateAndSetFile = (selected) => {
    if (uploadMutation.isPending) return;
    setUploadError("");
    setUploadResult(null);
    if (!selected) return;

    if (!selected.name.toLowerCase().endsWith(".csv")) {
      setUploadError("Hanya berkas berekstensi .csv yang diperbolehkan.");
      return;
    }
    if (selected.size === 0) {
      setUploadError("Berkas CSV kosong dan tidak memiliki data.");
      return;
    }
    if (selected.size > MAX_BYTES) {
      setUploadError("Ukuran berkas melebihi batas maksimal 50 MB.");
      return;
    }
    setFile(selected);
  };

  const handleFileInputChange = (e) => {
    const selected = e.target.files?.[0];
    e.target.value = "";
    validateAndSetFile(selected);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    if (!uploadMutation.isPending && !dragActive) {
      setDragActive(true);
    }
  };

  const handleDragLeave = (e) => {
    if (e.currentTarget.contains(e.relatedTarget)) return;
    setDragActive(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    if (uploadMutation.isPending) return;
    validateAndSetFile(e.dataTransfer.files?.[0]);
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

  const jobs = jobsQuery.data?.data || [];
  const metadata = jobsQuery.data?.metadata;
  const totalItems = metadata?.total_items ?? jobs.length;
  const isPaginated = totalItems > jobs.length;

  const processedJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return jobs;
    return jobs.filter((job) =>
      [job.original_filename, job.job_id, job.budget_cycle, job.fiscal_year]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [jobs, searchQuery]);

  const pageSummary = useMemo(() => {
    const stagingCount = jobs.filter((j) => j.status === "STAGING").length;
    const approvedCount = jobs.filter((j) => j.status === "APPROVED").length;
    const totalRows = jobs.reduce(
      (sum, j) => sum + (Number(j.total_rows_extracted) || 0),
      0,
    );
    return { stagingCount, approvedCount, totalRows };
  }, [jobs]);

  const statusKeys = Object.keys(INGESTION_STATUS_META);
  const hasActiveFilters = Boolean(statusFilter || searchQuery.trim());
  const selectedCycleLabel =
    BUDGET_CYCLES.find((c) => c.value === budgetCycle)?.label || budgetCycle;

  const resetFilters = () => {
    setStatusFilter("");
    setSearchQuery("");
    setPage(1);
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
                <Layers className="w-3 h-3" />
                Staging Pipeline · Sync 00.00 WIB
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/75 font-mono tabular-nums">
                {totalItems} pekerjaan tercatat
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Ingestion CSV &amp; Staging Pipeline
            </h1>
            <p className="text-xs sm:text-sm text-white/80 flex items-center gap-1.5 max-w-2xl">
              <Clock className="w-3.5 h-3.5 text-[#F3D58D] shrink-0" />
              <span>
                Pekerjaan berstatus <strong>APPROVED</strong> disinkronkan
                permanen otomatis setiap pukul <strong>00.00 WIB</strong>.
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href="/templates/template-ingestion.csv"
              download
              className="inline-flex items-center gap-2 text-xs font-semibold bg-gold text-[#0F2544] px-3.5 py-2 rounded-[3px] hover:brightness-105 transition"
            >
              <Download className="w-3.5 h-3.5" /> Unduh Template CSV
            </a>
            <Button
              type="button"
              variant="subtle"
              size="sm"
              onClick={() => jobsQuery.refetch()}
              disabled={jobsQuery.isFetching}
              className="bg-white/10 border-white/25 text-white hover:bg-white/20"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  jobsQuery.isFetching ? "animate-spin" : ""
                }`}
              />
              Muat Ulang
            </Button>
          </div>
        </div>
      </header>

      {/* Upload Workbench (Asymmetric 8 : 4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <section className="lg:col-span-8 bg-pure-white border border-hairline rounded-[6px] p-5 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-4">
            <div>
              <h2 className="text-base font-bold text-ink-primary flex items-center gap-2">
                <UploadCloud className="w-4 h-4 text-navy" />
                Unggah Berkas CSV Baru
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Target:{" "}
                <span className="font-mono font-semibold text-navy">
                  TA {fiscalYear} · {selectedCycleLabel}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="w-32">
                <label
                  htmlFor="ingestion-year"
                  className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
                >
                  Tahun
                </label>
                <select
                  id="ingestion-year"
                  value={fiscalYear}
                  disabled={uploadMutation.isPending}
                  onChange={(e) => setFiscalYear(Number(e.target.value))}
                  className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm font-mono text-ink-primary focus:outline-none focus:border-navy disabled:opacity-60"
                >
                  {FISCAL_YEARS.map((y) => (
                    <option key={y} value={y}>
                      TA {y}
                    </option>
                  ))}
                </select>
              </div>

              <div className="w-44">
                <label
                  htmlFor="ingestion-cycle"
                  className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
                >
                  Siklus
                </label>
                <select
                  id="ingestion-cycle"
                  value={budgetCycle}
                  disabled={uploadMutation.isPending}
                  onChange={(e) => setBudgetCycle(e.target.value)}
                  className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm text-ink-primary focus:outline-none focus:border-navy disabled:opacity-60"
                >
                  {BUDGET_CYCLES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={handleFileInputChange}
          />

          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`rounded-[6px] border-2 border-dashed p-6 sm:p-7 transition-colors ${
              dragActive
                ? "border-navy bg-navy/5"
                : file
                  ? "border-spent/50 bg-emerald-50/35"
                  : "border-border-strong bg-surface-subtle/40 hover:border-navy/40"
            }`}
          >
            {file ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-[4px] bg-emerald-100 border border-spent/25 text-spent flex items-center justify-center shrink-0">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p
                      className="text-sm font-bold text-ink-primary truncate"
                      title={file.name}
                    >
                      {file.name}
                    </p>
                    <p className="text-xs font-mono text-ink-secondary mt-0.5">
                      {formatFileSize(file.size)} · Siap diekstrak ke STAGING
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="subtle"
                    size="sm"
                    disabled={uploadMutation.isPending}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Ganti File
                  </Button>
                  <button
                    type="button"
                    disabled={uploadMutation.isPending}
                    onClick={() => {
                      setFile(null);
                      setUploadError("");
                    }}
                    aria-label="Hapus berkas terpilih"
                    className="h-8 w-8 rounded-[3px] border border-hairline bg-pure-white text-ink-muted hover:text-anomaly-high hover:border-anomaly-high/40 inline-flex items-center justify-center transition cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center space-y-2.5">
                <div className="w-11 h-11 rounded-full bg-navy/5 border border-navy/10 text-navy flex items-center justify-center mx-auto">
                  <UploadCloud className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-ink-primary">
                    Seret &amp; lepas berkas{" "}
                    <span className="font-mono text-navy">.csv</span> ke area
                    ini
                  </p>
                  <p className="text-xs text-ink-muted">
                    Maksimal 50 MB · gunakan kolom sesuai{" "}
                    <code className="font-mono text-[11px]">
                      template-ingestion.csv
                    </code>
                  </p>
                </div>
                <Button
                  type="button"
                  variant="subtle"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadMutation.isPending}
                  className="mt-1"
                >
                  Pilih Berkas dari Komputer
                </Button>
              </div>
            )}
          </div>

          {uploadError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-2.5 px-3.5 py-2.5 rounded-[4px] border border-anomaly-high/30 bg-rose-50 text-xs text-anomaly-high"
            >
              <span className="inline-flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{uploadError}</span>
              </span>
              <button
                type="button"
                onClick={() => setUploadError("")}
                aria-label="Tutup pesan error"
                className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {uploadResult && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-[4px] border border-spent/30 bg-emerald-50 text-xs text-spent font-medium"
            >
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{uploadResult.text}</span>
              </span>
              <div className="flex items-center gap-3 shrink-0">
                {uploadResult.jobId && (
                  <Link
                    to={`/admin/ingestion/${uploadResult.jobId}`}
                    className="inline-flex items-center gap-1 font-bold text-navy hover:underline"
                  >
                    Tinjau Sekarang <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setUploadResult(null)}
                  aria-label="Tutup pesan sukses"
                  className="opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-ink-muted">
              Berkas baru otomatis masuk antrean{" "}
              <span className="font-mono font-semibold text-ink-secondary">
                STAGING
              </span>{" "}
              sebelum ditinjau admin.
            </p>
            <Button
              type="button"
              disabled={!file || uploadMutation.isPending}
              onClick={() => uploadMutation.mutate()}
            >
              {uploadMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Mengunggah &amp; Mengekstrak...
                </>
              ) : (
                <>
                  <UploadCloud className="w-4 h-4" />
                  Unggah CSV ke Staging
                </>
              )}
            </Button>
          </div>
        </section>

        {/* Pipeline Guide Card */}
        <aside className="lg:col-span-4 bg-surface-subtle/70 border border-hairline rounded-[6px] p-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="border-b border-hairline pb-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-gold">
                Alur Pemrosesan
              </p>
              <h2 className="text-sm font-bold text-ink-primary mt-0.5">
                3 Tahap Validasi Data
              </h2>
            </div>

            <ol className="space-y-3.5 text-xs text-ink-secondary">
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-[4px] bg-navy text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                  01
                </span>
                <div>
                  <p className="font-semibold text-ink-primary">
                    Ekstraksi ke STAGING
                  </p>
                  <p className="text-ink-muted mt-0.5 leading-relaxed">
                    Sistem mem-parsing baris{" "}
                    <span className="font-mono">budgets</span> &amp;{" "}
                    <span className="font-mono">receipts</span> tanpa mengubah
                    data produksi.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-[4px] bg-gold text-[#0F2544] font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                  02
                </span>
                <div>
                  <p className="font-semibold text-ink-primary">
                    Kurasi &amp; Keputusan Admin
                  </p>
                  <p className="text-ink-muted mt-0.5 leading-relaxed">
                    Periksa tabel atau koreksi raw JSON, lalu tandai{" "}
                    <span className="font-mono">APPROVED</span> atau{" "}
                    <span className="font-mono">REJECTED</span>.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-[4px] bg-spent text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                  03
                </span>
                <div>
                  <p className="font-semibold text-ink-primary">
                    Sinkronisasi 00.00 WIB
                  </p>
                  <p className="text-ink-muted mt-0.5 leading-relaxed">
                    Job <span className="font-mono">APPROVED</span> otomatis
                    diterapkan ke tabel utama setiap tengah malam WIB.
                  </p>
                </div>
              </li>
            </ol>
          </div>

          <div className="pt-3 border-t border-hairline flex items-center justify-between text-[11px] text-ink-muted">
            <span className="font-mono">Maks. 50 MB / CSV</span>
            <a
              href="/templates/template-ingestion.csv"
              download
              className="font-semibold text-navy hover:underline inline-flex items-center gap-1"
            >
              <Download className="w-3 h-3" /> template-ingestion.csv
            </a>
          </div>
        </aside>
      </div>

      {/* History Section */}
      <section className="space-y-4 pt-2">
        {/* Summary Strip */}
        {!jobsQuery.isLoading && !jobsQuery.isError && jobs.length > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-pure-white border border-hairline border-l-4 border-l-navy rounded-[4px] px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Total Pekerjaan
              </p>
              <p className="text-xl font-bold text-navy font-mono tabular-nums mt-1">
                {totalItems}
              </p>
            </div>
            <div className="bg-pure-white border border-hairline border-l-4 border-l-gold rounded-[4px] px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Menunggu Review{isPaginated ? " (Hal. Ini)" : ""}
              </p>
              <p className="text-xl font-bold text-[#8C6418] font-mono tabular-nums mt-1">
                {pageSummary.stagingCount}
              </p>
            </div>
            <div className="bg-pure-white border border-hairline border-l-4 border-l-spent rounded-[4px] px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Siap Sinkron{isPaginated ? " (Hal. Ini)" : ""}
              </p>
              <p className="text-xl font-bold text-spent font-mono tabular-nums mt-1">
                {pageSummary.approvedCount}
              </p>
            </div>
            <div className="bg-pure-white border border-hairline border-l-4 border-l-slate-300 rounded-[4px] px-4 py-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Baris Terekstrak{isPaginated ? " (Hal. Ini)" : ""}
              </p>
              <p className="text-xl font-bold text-ink-primary font-mono tabular-nums mt-1">
                {pageSummary.totalRows}
              </p>
            </div>
          </div>
        )}

        {/* Filter & Search Toolbar */}
        <div className="bg-pure-white border border-hairline rounded-[6px] p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink-primary">
              Riwayat Pekerjaan Ingestion
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Klik <strong>Tinjau</strong> untuk memeriksa baris budgets, nota
              kas, atau mengoreksi raw JSON.
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-end gap-2.5 w-full lg:w-auto">
            <div className="w-44 shrink-0">
              <label
                htmlFor="ingestion-status-filter"
                className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
              >
                Status
              </label>
              <select
                id="ingestion-status-filter"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm text-ink-primary focus:outline-none focus:border-navy"
              >
                <option value="">Semua Status</option>
                {statusKeys.map((s) => (
                  <option key={s} value={s}>
                    {INGESTION_STATUS_META[s]?.label || s}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 min-w-[180px] sm:w-64 sm:flex-none">
              <label
                htmlFor="ingestion-search"
                className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
              >
                Cari{isPaginated ? " (Hal. Ini)" : ""}
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="ingestion-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Nama berkas atau Job ID..."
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

            {hasActiveFilters && (
              <Button
                type="button"
                variant="subtle"
                onClick={resetFilters}
                className="h-10 shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </Button>
            )}
          </div>
        </div>

        {/* States & Table */}
        {jobsQuery.isLoading && <EditorialSkeleton rows={4} />}
        {jobsQuery.isError && (
          <ErrorState error={jobsQuery.error} onRetry={jobsQuery.refetch} />
        )}
        {!jobsQuery.isLoading && !jobsQuery.isError && jobs.length === 0 && (
          <EmptyState
            title="Belum ada riwayat pekerjaan ingestion"
            description={
              statusFilter
                ? `Tidak ada berkas dengan status ${INGESTION_STATUS_META[statusFilter]?.label || statusFilter}.`
                : "Unggah berkas CSV di atas untuk memulai staging pipeline."
            }
            action={
              statusFilter && (
                <Button type="button" variant="subtle" onClick={resetFilters}>
                  <RotateCcw className="w-3.5 h-3.5" /> Tampilkan Semua Status
                </Button>
              )
            }
          />
        )}

        {!jobsQuery.isLoading && !jobsQuery.isError && jobs.length > 0 && (
          <div className="bg-pure-white border border-hairline rounded-[6px] overflow-hidden shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
            <div className="px-4 py-2.5 border-b border-hairline bg-surface-subtle/40 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
              <span>
                Menampilkan{" "}
                <strong className="font-mono text-ink-primary">
                  {processedJobs.length}
                </strong>{" "}
                dari{" "}
                <strong className="font-mono text-ink-primary">
                  {totalItems}
                </strong>{" "}
                pekerjaan
                {searchQuery && isPaginated
                  ? " (pencarian pada halaman aktif)"
                  : ""}
              </span>
              {statusFilter && (
                <span className="px-2 py-0.5 rounded-full bg-navy/5 border border-navy/10 font-mono text-[11px] text-navy">
                  status: {statusFilter}
                </span>
              )}
            </div>

            {processedJobs.length === 0 ? (
              <div className="py-12 px-4 text-center">
                <p className="text-sm font-semibold text-ink-primary">
                  Berkas &ldquo;{searchQuery}&rdquo; tidak ditemukan
                </p>
                <p className="text-xs text-ink-muted mt-1">
                  {isPaginated
                    ? "Coba kata kunci lain atau periksa halaman tabel berikutnya."
                    : "Coba ubah kata kunci pencarian Anda."}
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
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-sm text-left border-collapse">
                  <thead>
                    <tr className="border-b border-ink-primary/80 text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/60">
                      <th className="py-3 px-4">Nama Berkas</th>
                      <th className="py-3 px-4">TA / Siklus</th>
                      <th className="py-3 px-4 text-right">Baris</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Diunggah (WIB)</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {processedJobs.map((job) => {
                      const meta = INGESTION_STATUS_META[job.status] || {
                        label: job.status,
                        className: "bg-surface-subtle text-ink-secondary",
                      };
                      const isStaging = job.status === "STAGING";

                      return (
                        <tr
                          key={job.job_id}
                          className={`group hover:bg-surface-subtle/60 transition-colors ${
                            isStaging ? "bg-gold-soft/15" : ""
                          }`}
                        >
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-8 h-8 rounded-[4px] border flex items-center justify-center shrink-0 ${
                                  isStaging
                                    ? "bg-gold-soft/70 border-gold/30 text-navy"
                                    : "bg-surface-subtle border-hairline text-ink-secondary"
                                }`}
                              >
                                <FileSpreadsheet className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <Link
                                  to={`/admin/ingestion/${job.job_id}`}
                                  title={job.original_filename}
                                  className="block font-semibold text-ink-primary group-hover:text-navy truncate max-w-[260px]"
                                >
                                  {job.original_filename}
                                </Link>
                                <button
                                  type="button"
                                  onClick={() => handleCopyId(job.job_id)}
                                  title={`Salin Job ID: ${job.job_id}`}
                                  className="inline-flex items-center gap-1 text-[10.5px] font-mono text-ink-muted hover:text-navy mt-0.5 cursor-pointer"
                                >
                                  {copiedId === job.job_id ? (
                                    <>
                                      <Check className="w-3 h-3 text-spent" />
                                      Tersalin
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      {shortenId(job.job_id)}
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="inline-flex px-2 py-0.5 rounded-[3px] bg-navy/5 border border-navy/10 font-mono text-xs font-semibold text-navy">
                              {job.fiscal_year} / {job.budget_cycle}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-ink-primary whitespace-nowrap">
                            {job.total_rows_extracted}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded-[3px] ${meta.className}`}
                            >
                              {meta.label}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-xs font-mono text-ink-muted whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                              {formatDateTimeWIB(job.created_at)}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <Link
                              to={`/admin/ingestion/${job.job_id}`}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[3px] text-xs font-semibold transition ${
                                isStaging
                                  ? "bg-navy text-white hover:bg-navy-hover"
                                  : "text-navy border border-hairline hover:border-navy/40 hover:bg-navy/5"
                              }`}
                            >
                              {isStaging ? "Tinjau" : "Detail"}
                              <ArrowRight className="w-3.5 h-3.5" />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {!jobsQuery.isLoading && !jobsQuery.isError && jobs.length > 0 && (
          <Pagination metadata={metadata} onPageChange={setPage} />
        )}
      </section>
    </div>
  );
}
