import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UploadCloud, Download, Clock } from "lucide-react";
import { ingestionService } from "@/services/ingestion.service";
import {
  FISCAL_YEARS,
  BUDGET_CYCLES,
  INGESTION_STATUS_META,
} from "@/lib/constants";
import { formatDateTimeWIB } from "@/lib/format";
import { extractApiError } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

const MAX_BYTES = 50 * 1024 * 1024; // 50 MB

export default function AdminIngestionPage() {
  const queryClient = useQueryClient();
  const [fiscalYear, setFiscalYear] = useState(2026);
  const [budgetCycle, setBudgetCycle] = useState("MURNI");
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadSuccess, setUploadSuccess] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);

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
      setUploadSuccess(
        `Berhasil diunggah: ${res.original_filename} (${res.total_rows_extracted} baris, status ${res.status}).`,
      );
      setUploadError("");
      setFile(null);
      queryClient.invalidateQueries({ queryKey: ["ingestion-jobs"] });
    },
    onError: (err) => {
      setUploadError(extractApiError(err).display);
      setUploadSuccess("");
    },
  });

  const validateAndSetFile = (selected) => {
    setUploadError("");
    setUploadSuccess("");
    if (!selected) return;
    if (!selected.name.toLowerCase().endsWith(".csv")) {
      setUploadError("Hanya berkas berekstensi .csv yang diperbolehkan.");
      return;
    }
    if (selected.size > MAX_BYTES) {
      setUploadError("Ukuran berkas melebihi batas maksimal 50 MB.");
      return;
    }
    setFile(selected);
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-hairline pb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink-primary">
            Ingestion CSV & Staging Pipeline
          </h1>
          <p className="text-sm text-ink-secondary mt-0.5 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-gold" />
            Pekerjaan berstatus <strong>APPROVED</strong> disinkronkan permanen
            otomatis setiap pukul <strong>00.00 WIB</strong>.
          </p>
        </div>
        <a
          href="/templates/template-ingestion.csv"
          download
          className="inline-flex items-center gap-2 text-xs font-semibold text-navy border border-navy px-3 py-2 rounded-[2px] hover:bg-navy hover:text-white transition-colors"
        >
          <Download className="w-3.5 h-3.5" /> Unduh template-ingestion.csv
        </a>
      </div>

      {/* Upload Box */}
      <div className="bg-pure-white border border-hairline rounded-[4px] p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
          <Select
            label="Tahun Anggaran"
            value={fiscalYear}
            onChange={(e) => setFiscalYear(Number(e.target.value))}
          >
            {FISCAL_YEARS.map((y) => (
              <option key={y} value={y}>
                TA {y}
              </option>
            ))}
          </Select>
          <Select
            label="Siklus"
            value={budgetCycle}
            onChange={(e) => setBudgetCycle(e.target.value)}
          >
            {BUDGET_CYCLES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            validateAndSetFile(e.dataTransfer.files?.[0]);
          }}
          className={`border-2 border-dashed rounded-[4px] p-8 text-center transition-colors ${
            dragActive
              ? "border-navy bg-navy-soft/40"
              : "border-border-strong bg-surface-subtle/30"
          }`}
        >
          <UploadCloud className="w-8 h-8 text-navy mx-auto mb-2" />
          <p className="text-sm font-medium text-ink-primary">
            Seret & lepas berkas <span className="font-mono">.csv</span> ke sini
            (maks. 50 MB)
          </p>
          <label className="mt-3 inline-block text-xs font-semibold text-navy underline cursor-pointer">
            Pilih berkas dari komputer
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => validateAndSetFile(e.target.files?.[0])}
            />
          </label>
          {file && (
            <p className="mt-3 text-xs font-mono text-spent">
              Siap diunggah: {file.name} ({(file.size / 1024).toFixed(1)} KB)
            </p>
          )}
        </div>

        {uploadError && (
          <p className="text-xs text-anomaly-high">{uploadError}</p>
        )}
        {uploadSuccess && (
          <p className="text-xs text-normal font-medium">{uploadSuccess}</p>
        )}

        <Button
          disabled={!file || uploadMutation.isPending}
          onClick={() => uploadMutation.mutate()}
        >
          {uploadMutation.isPending
            ? "Mengunggah & Mengekstrak..."
            : "Unggah CSV ke Staging"}
        </Button>
      </div>

      {/* History */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink-primary">
            Riwayat Pekerjaan Ingestion
          </h2>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="bg-pure-white border border-border-strong rounded-[2px] px-3 py-1.5 text-xs"
          >
            <option value="">Semua Status</option>
            {Object.keys(INGESTION_STATUS_META).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        {jobsQuery.isLoading && <EditorialSkeleton rows={4} />}
        {jobsQuery.isError && (
          <ErrorState error={jobsQuery.error} onRetry={jobsQuery.refetch} />
        )}
        {jobsQuery.data?.data?.length === 0 && (
          <EmptyState title="Belum ada riwayat pekerjaan ingestion" />
        )}
        {jobsQuery.data?.data?.length > 0 && (
          <div className="overflow-x-auto bg-pure-white border border-hairline rounded-[4px]">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-ink-primary text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/50">
                  <th className="py-3 px-4">Nama Berkas</th>
                  <th className="py-3 px-4">TA / Siklus</th>
                  <th className="py-3 px-4 text-right">Baris</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Diunggah</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {jobsQuery.data.data.map((job) => {
                  const meta = INGESTION_STATUS_META[job.status] || {
                    label: job.status,
                    className: "bg-surface-subtle text-ink-secondary",
                  };
                  return (
                    <tr key={job.job_id} className="hover:bg-surface-subtle/40">
                      <td className="py-3 px-4 font-medium">
                        {job.original_filename}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono">
                        {job.fiscal_year} / {job.budget_cycle}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {job.total_rows_extracted}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 text-[11px] font-semibold rounded-[2px] ${meta.className}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-ink-muted whitespace-nowrap">
                        {formatDateTimeWIB(job.created_at)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Link
                          to={`/admin/ingestion/${job.job_id}`}
                          className="text-xs font-semibold text-navy hover:underline"
                        >
                          Tinjau →
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          metadata={jobsQuery.data?.metadata}
          onPageChange={setPage}
        />
      </section>
    </div>
  );
}
