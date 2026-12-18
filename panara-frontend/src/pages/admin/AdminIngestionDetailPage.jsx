import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import { ingestionService } from "@/services/ingestion.service";
import { INGESTION_STATUS_META } from "@/lib/constants";
import { formatDateTimeWIB, formatRupiahCompact } from "@/lib/format";
import { extractApiError, safeJsonParse } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";
import { EditorialSkeleton, ErrorState } from "@/components/ui/States";

export default function AdminIngestionDetailPage() {
  const { jobId } = useParams();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState("table"); // 'table' | 'json'
  const [rawJsonText, setRawJsonText] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");

  const detailQuery = useQuery({
    queryKey: ["ingestion-job-detail", jobId],
    queryFn: () => ingestionService.getJobDetail(jobId),
    enabled: Boolean(jobId),
  });

  useEffect(() => {
    if (detailQuery.data?.raw_extracted_data) {
      setRawJsonText(
        JSON.stringify(detailQuery.data.raw_extracted_data, null, 2),
      );
    }
  }, [detailQuery.data]);

  const statusMutation = useMutation({
    mutationFn: (payload) => ingestionService.updateJobStatus(jobId, payload),
    onSuccess: (res) => {
      setActionSuccess(`Status berhasil diperbarui menjadi ${res.status}.`);
      setActionError("");
      queryClient.invalidateQueries({
        queryKey: ["ingestion-job-detail", jobId],
      });
      queryClient.invalidateQueries({ queryKey: ["ingestion-jobs"] });
    },
    onError: (err) => setActionError(extractApiError(err).display),
  });

  const handleDecision = (status) => {
    setActionError("");
    setActionSuccess("");
    if (status === "REJECTED" && reviewNote.trim().length < 5) {
      setActionError(
        "Catatan penolakan (review_note) wajib minimal 5 karakter.",
      );
      return;
    }
    let curatedRawData = null;
    if (status === "APPROVED" && tab === "json" && rawJsonText.trim()) {
      const parsed = safeJsonParse(rawJsonText);
      if (!parsed.ok) {
        setActionError(`Format JSON tidak valid: ${parsed.error}`);
        return;
      }
      curatedRawData = parsed.value;
    }
    statusMutation.mutate({
      status,
      review_note: reviewNote.trim() || undefined,
      curated_raw_data: curatedRawData,
    });
  };

  if (detailQuery.isLoading) return <EditorialSkeleton rows={8} />;
  if (detailQuery.isError)
    return (
      <ErrorState error={detailQuery.error} onRetry={detailQuery.refetch} />
    );

  const job = detailQuery.data;
  const meta = INGESTION_STATUS_META[job.status] || {
    label: job.status,
    className: "bg-surface-subtle text-ink-secondary",
  };
  const extracted = job.raw_extracted_data || {};
  const isStaging = job.status === "STAGING";

  return (
    <div className="space-y-6">
      <Link
        to="/admin/ingestion"
        className="inline-flex items-center gap-1.5 text-sm text-ink-secondary hover:text-navy"
      >
        <ArrowLeft className="w-4 h-4" /> Kembali ke Daftar Ingestion
      </Link>

      <div className="border-b border-hairline pb-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink-primary">
            {job.original_filename}
          </h1>
          <p className="text-xs font-mono text-ink-muted mt-1">
            Job ID: {job.job_id} · TA {job.fiscal_year} ({job.budget_cycle}) ·{" "}
            {formatDateTimeWIB(job.created_at)}
          </p>
        </div>
        <span
          className={`px-2.5 py-1 text-xs font-semibold rounded-[2px] ${meta.className}`}
        >
          {meta.label}
        </span>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-hairline gap-6 text-sm">
        <button
          type="button"
          onClick={() => setTab("table")}
          className={`pb-2.5 border-b-2 font-medium cursor-pointer ${
            tab === "table"
              ? "border-gold text-navy"
              : "border-transparent text-ink-muted"
          }`}
        >
          Tabel Terbaca
        </button>
        <button
          type="button"
          onClick={() => setTab("json")}
          className={`pb-2.5 border-b-2 font-medium cursor-pointer ${
            tab === "json"
              ? "border-gold text-navy"
              : "border-transparent text-ink-muted"
          }`}
        >
          Raw JSON Viewer / Editor
        </button>
      </div>

      {tab === "table" ? (
        <div className="space-y-6">
          <div className="bg-pure-white border border-hairline rounded-[4px] p-5 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.06em] text-navy">
              Budgets ({extracted.budgets?.length || 0})
            </h2>
            {extracted.budgets?.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-hairline text-ink-muted">
                      <th className="py-2 pr-3">Kode</th>
                      <th className="py-2 px-3">Sektor</th>
                      <th className="py-2 px-3 text-right">Disalurkan</th>
                      <th className="py-2 pl-3 text-right">Dibelanjakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline font-mono tabular-nums">
                    {extracted.budgets.map((b, i) => (
                      <tr key={i}>
                        <td className="py-2 pr-3">{b.sector_code}</td>
                        <td className="py-2 px-3 font-sans">{b.sector_name}</td>
                        <td className="py-2 px-3 text-right">
                          {formatRupiahCompact(b.allocated_amount)}
                        </td>
                        <td className="py-2 pl-3 text-right">
                          {formatRupiahCompact(b.spent_amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-ink-muted">Tidak ada entri budgets.</p>
            )}
          </div>

          <div className="bg-pure-white border border-hairline rounded-[4px] p-5 space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.06em] text-navy">
              Receipts ({extracted.receipts?.length || 0})
            </h2>
            {extracted.receipts?.length > 0 ? (
              <div className="divide-y divide-hairline text-xs">
                {extracted.receipts.map((r, i) => (
                  <div key={i} className="py-3 space-y-1">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-semibold text-ink-primary">
                        {r.title}
                      </span>
                      <span className="font-mono text-navy">
                        {r.sp2d_number}
                      </span>
                    </div>
                    <p className="text-ink-secondary">
                      {r.opd_name} → {r.vendor_name} · {r.items?.length || 0}{" "}
                      item
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                Tidak ada entri receipts.
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-ink-muted">
            {isStaging
              ? "Anda dapat mengoreksi raw JSON di bawah sebelum menekan Setujui (APPROVED)."
              : "Mode baca saja karena status pekerjaan sudah bukan STAGING."}
          </p>
          <textarea
            value={rawJsonText}
            onChange={(e) => setRawJsonText(e.target.value)}
            readOnly={!isStaging}
            rows={18}
            className="w-full font-mono text-xs bg-pure-white border border-border-strong rounded-[2px] p-4 focus:outline-none focus:border-navy"
          />
        </div>
      )}

      {/* Review Decision */}
      {isStaging && (
        <div className="bg-pure-white border border-hairline rounded-[4px] p-5 space-y-4">
          <h2 className="text-base font-semibold text-ink-primary">
            Keputusan Tinjauan Admin
          </h2>
          <Textarea
            label="Catatan Review (wajib min. 5 karakter jika menolak)"
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
            rows={3}
          />
          {actionError && (
            <p className="text-xs text-anomaly-high">{actionError}</p>
          )}
          {actionSuccess && (
            <p className="text-xs text-normal font-medium">{actionSuccess}</p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button
              disabled={statusMutation.isPending}
              onClick={() => handleDecision("APPROVED")}
            >
              <CheckCircle2 className="w-4 h-4" /> Setujui (APPROVED)
            </Button>
            <Button
              variant="danger"
              disabled={statusMutation.isPending}
              onClick={() => handleDecision("REJECTED")}
            >
              <XCircle className="w-4 h-4" /> Tolak (REJECTED)
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
