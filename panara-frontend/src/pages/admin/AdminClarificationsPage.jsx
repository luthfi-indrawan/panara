import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert, MessageSquareWarning } from "lucide-react";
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

export default function AdminClarificationsPage() {
  const { regionCode } = useRegionScope();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState("anomalies"); // 'anomalies' | 'moderation'
  const [clarifyTarget, setClarifyTarget] = useState(null);
  const [statement, setStatement] = useState("");
  const [pdfFile, setPdfFile] = useState(null);
  const [markClarified, setMarkClarified] = useState(true);
  const [statusMsg, setStatusMsg] = useState("");

  // Manual moderation by UUID (celah API Contract #4)
  const [feedbackIdInput, setFeedbackIdInput] = useState("");
  const [modReason, setModReason] = useState("");

  const anomaliesQuery = useQuery({
    queryKey: ["admin-anomalies", regionCode],
    queryFn: () =>
      receiptService.listPriceAnomalies({ region_code: regionCode, limit: 30 }),
    enabled: Boolean(regionCode),
  });

  const clarifyMutation = useMutation({
    mutationFn: () =>
      feedbackService.createOfficialClarification(clarifyTarget.receipt_id, {
        statement,
        markItemsClarified: markClarified,
        attachment: pdfFile || undefined,
      }),
    onSuccess: () => {
      setClarifyTarget(null);
      setStatement("");
      setPdfFile(null);
      setStatusMsg("Klarifikasi resmi berhasil diterbitkan.");
      queryClient.invalidateQueries({ queryKey: ["admin-anomalies"] });
    },
    onError: (err) => setStatusMsg(extractApiError(err).display),
  });

  const modMutation = useMutation({
    mutationFn: () =>
      feedbackService.moderateFeedback(feedbackIdInput.trim(), {
        status: "HIDDEN_MODERATION",
        moderation_reason: modReason.trim(),
      }),
    onSuccess: () => {
      setFeedbackIdInput("");
      setModReason("");
      setStatusMsg("Feedback berhasil disembunyikan (HIDDEN_MODERATION).");
    },
    onError: (err) => setStatusMsg(extractApiError(err).display),
  });

  return (
    <div className="space-y-6">
      <div className="border-b border-hairline pb-4">
        <h1 className="text-2xl font-bold text-ink-primary">
          Klarifikasi Resmi & Moderasi
        </h1>
        <p className="text-sm text-ink-secondary mt-0.5">
          Tindak lanjuti deviasi harga tinggi wilayah{" "}
          <span className="font-mono font-semibold text-navy">
            {regionCode}
          </span>
          .
        </p>
      </div>

      <div className="flex gap-6 border-b border-hairline text-sm">
        <button
          type="button"
          onClick={() => setTab("anomalies")}
          className={`pb-2.5 border-b-2 font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
            tab === "anomalies"
              ? "border-gold text-navy"
              : "border-transparent text-ink-muted"
          }`}
        >
          <ShieldAlert className="w-4 h-4" /> Antrean Deviasi Tinggi
        </button>
        <button
          type="button"
          onClick={() => setTab("moderation")}
          className={`pb-2.5 border-b-2 font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
            tab === "moderation"
              ? "border-gold text-navy"
              : "border-transparent text-ink-muted"
          }`}
        >
          <MessageSquareWarning className="w-4 h-4" /> Moderasi Feedback
        </button>
      </div>

      {statusMsg && (
        <p className="text-xs font-medium bg-navy-soft text-navy px-3 py-2 rounded-[2px]">
          {statusMsg}
        </p>
      )}

      {tab === "anomalies" ? (
        <div className="space-y-4">
          {anomaliesQuery.isLoading && <EditorialSkeleton rows={5} />}
          {anomaliesQuery.isError && (
            <ErrorState
              error={anomaliesQuery.error}
              onRetry={anomaliesQuery.refetch}
            />
          )}
          {anomaliesQuery.data?.data?.length === 0 && (
            <EmptyState title="Tidak ada item deviasi tinggi menunggu klarifikasi" />
          )}
          {anomaliesQuery.data?.data?.length > 0 && (
            <div className="divide-y divide-hairline bg-pure-white border border-hairline rounded-[4px]">
              {anomaliesQuery.data.data.map((item) => (
                <div
                  key={item.item_id}
                  className="p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-ink-primary">
                        {item.item_name}
                      </span>
                      <Badge variant="danger" className="font-mono">
                        +{formatPercent(item.deviation_pct)}
                      </Badge>
                    </div>
                    <p className="text-xs text-ink-secondary mt-0.5">
                      {item.opd_name} · Harga: {formatRupiah(item.unit_price)}{" "}
                      (Patokan: {formatRupiah(item.benchmark_price)})
                    </p>
                  </div>
                  <Button size="sm" onClick={() => setClarifyTarget(item)}>
                    Terbitkan Klarifikasi
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            modMutation.mutate();
          }}
          className="bg-pure-white border border-hairline rounded-[4px] p-6 max-w-xl space-y-4"
        >
          <p className="text-xs text-ink-muted">
            Karena API contract belum menyediakan endpoint daftar moderasi
            global (<code>GET /api/v1/admin/feedbacks</code>), Anda dapat
            memoderasi feedback secara inline langsung di halaman publik Nota
            Kas/Berita, atau memasukkan UUID feedback di bawah ini.
          </p>
          <Input
            label="UUID Feedback"
            required
            placeholder="00000000-0000-0000-0000-000000000000"
            value={feedbackIdInput}
            onChange={(e) => setFeedbackIdInput(e.target.value)}
          />
          <Textarea
            label="Alasan Moderasi (min. 10 karakter)"
            required
            value={modReason}
            onChange={(e) => setModReason(e.target.value)}
            rows={3}
          />
          <Button
            type="submit"
            variant="danger"
            disabled={
              modReason.trim().length < 10 ||
              !feedbackIdInput.trim() ||
              modMutation.isPending
            }
          >
            Sembunyikan Feedback
          </Button>
        </form>
      )}

      <Modal
        open={Boolean(clarifyTarget)}
        onClose={() => setClarifyTarget(null)}
        title={`Klarifikasi: ${clarifyTarget?.item_name || ""}`}
        subtitle="Lampiran PDF (maks. 20 MB) otomatis dipindai untuk penyamaran data pribadi (UU PDP)."
      >
        <div className="space-y-4">
          <Textarea
            label="Pernyataan Resmi Instansi (min. 10 karakter)"
            value={statement}
            onChange={(e) => setStatement(e.target.value)}
            rows={4}
          />
          <div>
            <label className="block text-xs font-semibold uppercase tracking-[0.04em] text-ink-secondary mb-1.5">
              Lampiran PDF Bukti (opsional, maks. 20 MB)
            </label>
            <input
              type="file"
              accept="application/pdf"
              onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
              className="text-xs"
            />
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={markClarified}
              onChange={(e) => setMarkClarified(e.target.checked)}
              className="accent-navy"
            />
            Ubah status item anomali menjadi CLARIFIED
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="subtle" onClick={() => setClarifyTarget(null)}>
              Batal
            </Button>
            <Button
              disabled={
                statement.trim().length < 10 || clarifyMutation.isPending
              }
              onClick={() => clarifyMutation.mutate()}
            >
              Terbitkan
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
