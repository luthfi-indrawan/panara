import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, BadgeCheck, FileDown } from "lucide-react";
import { receiptService } from "@/services/receipt.service";
import { auditService } from "@/services/audit.service";
import { feedbackService } from "@/services/feedback.service";
import { formatDateTimeWIB } from "@/lib/format";
import { extractApiError } from "@/lib/utils";
import { ReceiptPaper } from "@/components/receipt/ReceiptPaper";
import { AiCopilotPanel } from "@/components/receipt/AiCopilotPanel";
import { AuditTrailList } from "@/components/receipt/AuditTrailList";
import { FeedbackThread } from "@/components/feedback/FeedbackThread";
import { EditorialSkeleton, ErrorState } from "@/components/ui/States";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Input";

export default function ReceiptDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();

  const [clarifyOpen, setClarifyOpen] = useState(false);
  const [statement, setStatement] = useState("");
  const [pdfFile, setPdfFile] = useState(null);
  const [markClarified, setMarkClarified] = useState(true);

  const receiptQuery = useQuery({
    queryKey: ["receipt-detail", id],
    queryFn: () => receiptService.getReceiptDetail(id),
    enabled: Boolean(id),
  });

  const auditQuery = useQuery({
    queryKey: ["entity-audit-trail", id],
    queryFn: () => auditService.getEntityAuditTrail(id),
    enabled: Boolean(id),
  });

  const clarifyMutation = useMutation({
    mutationFn: () =>
      feedbackService.createOfficialClarification(id, {
        statement,
        markItemsClarified: markClarified,
        attachment: pdfFile || undefined,
      }),
    onSuccess: () => {
      setClarifyOpen(false);
      setStatement("");
      setPdfFile(null);
      queryClient.invalidateQueries({ queryKey: ["receipt-detail", id] });
      queryClient.invalidateQueries({ queryKey: ["entity-audit-trail", id] });
    },
  });

  if (receiptQuery.isLoading) {
    return (
      <div className="max-w-[1280px] mx-auto px-6 lg:px-12 py-10">
        <EditorialSkeleton rows={8} />
      </div>
    );
  }

  if (receiptQuery.isError) {
    return (
      <div className="max-w-[1280px] mx-auto px-6 lg:px-12 py-10 space-y-4">
        <Link
          to="/nota-kas"
          className="inline-flex items-center gap-1.5 text-sm text-navy hover:underline"
        >
          <ArrowLeft className="w-4 h-4" /> Kembali ke Katalog Nota Kas
        </Link>
        <ErrorState error={receiptQuery.error} onRetry={receiptQuery.refetch} />
      </div>
    );
  }

  const receipt = receiptQuery.data;
  const clarifications = receipt?.official_clarifications || [];

  return (
    <div className="max-w-[1280px] mx-auto px-6 lg:px-12 py-8 lg:py-10">
      <Link
        to="/nota-kas"
        className="inline-flex items-center gap-1.5 text-sm text-ink-secondary hover:text-navy mb-6"
      >
        <ArrowLeft className="w-4 h-4" /> Kembali ke Katalog Nota Kas
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Left Sticky ReceiptPaper */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 pb-6">
          <ReceiptPaper receipt={receipt} />
        </div>

        {/* Right Column: Official Clarification, AI Co-Pilot, Audit Trail, Feedback */}
        <div className="lg:col-span-7 space-y-10">
          {clarifications.length > 0 && (
            <section className="space-y-3">
              {clarifications.map((c) => (
                <div
                  key={c.id}
                  className="bg-pure-white border-l-4 border-gold border border-hairline p-5 rounded-[2px] shadow-[var(--shadow-float-soft)]"
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-navy mb-2">
                    <BadgeCheck className="w-4 h-4 text-gold" />
                    <span>Klarifikasi Resmi Pemerintah Terverifikasi</span>
                    <span className="text-ink-muted font-normal">
                      · {formatDateTimeWIB(c.created_at)}
                    </span>
                  </div>
                  <p className="text-sm text-ink-primary leading-relaxed whitespace-pre-line">
                    {c.statement}
                  </p>
                  <div className="mt-3 pt-3 border-t border-hairline flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                    <span>
                      Oleh {c.issued_by?.full_name} —{" "}
                      {c.issued_by?.department_name}
                    </span>
                    {c.attachment_url && (
                      <a
                        href={c.attachment_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-navy font-medium hover:underline"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        Unduh Bukti PDF (Tersamar PII)
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* On-demand AI Forensic Co-Pilot */}
          <AiCopilotPanel receiptId={id} />

          {/* Public Audit Trail */}
          <section className="space-y-3">
            <h3 className="text-base font-semibold text-ink-primary border-b border-hairline pb-2">
              Jejak Audit Publik (Immutable)
            </h3>
            {auditQuery.isLoading && <EditorialSkeleton rows={2} />}
            {auditQuery.isError && (
              <ErrorState
                error={auditQuery.error}
                onRetry={auditQuery.refetch}
              />
            )}
            {auditQuery.data && <AuditTrailList logs={auditQuery.data} />}
          </section>

          {/* Citizen Feedback Thread */}
          <FeedbackThread
            targetType="receipt"
            targetId={id}
            ownerRegionCode={receipt?.region?.region_code}
            onAdminClarifyClick={() => setClarifyOpen(true)}
          />
        </div>
      </div>

      {/* Inline Admin Clarification Modal */}
      <Modal
        open={clarifyOpen}
        onClose={() => setClarifyOpen(false)}
        title="Terbitkan Klarifikasi Resmi"
        subtitle="Lampiran PDF (maks 20 MB) akan dipindai untuk penyamaran data pribadi sesuai UU PDP."
      >
        <div className="space-y-4">
          <Textarea
            label="Pernyataan Resmi Instansi (min. 10 karakter)"
            value={statement}
            onChange={(e) => setStatement(e.target.value)}
            rows={4}
            placeholder="Jelaskan spesifikasi teknis, kontrak e-Katalog, atau dasar kewajaran harga..."
          />
          <div>
            <label className="block text-xs font-semibold uppercase tracking-[0.04em] text-ink-secondary mb-1.5">
              Lampiran Bukti Pendukung (PDF, opsional, maks. 20 MB)
            </label>
            <input
              type="file"
              accept="application/pdf"
              onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
              className="text-xs text-ink-secondary"
            />
            <p className="text-[11px] text-ink-muted mt-1">
              Sesuai UU PDP, NIK, nomor rekening pribadi, dan tanda tangan basah
              disamarkan otomatis oleh server.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs text-ink-primary cursor-pointer">
            <input
              type="checkbox"
              checked={markClarified}
              onChange={(e) => setMarkClarified(e.target.checked)}
              className="accent-navy"
            />
            Tandai item HIGH_DEVIATION pada Nota Kas ini sebagai CLARIFIED
          </label>
          {clarifyMutation.isError && (
            <p className="text-xs text-anomaly-high">
              {extractApiError(clarifyMutation.error).display}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="subtle" onClick={() => setClarifyOpen(false)}>
              Batal
            </Button>
            <Button
              disabled={
                statement.trim().length < 10 || clarifyMutation.isPending
              }
              onClick={() => clarifyMutation.mutate()}
            >
              {clarifyMutation.isPending
                ? "Menerbitkan..."
                : "Terbitkan Klarifikasi"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
