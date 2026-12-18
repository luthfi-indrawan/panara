import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, CheckSquare, Archive, Pencil } from "lucide-react";
import { receiptService } from "@/services/receipt.service";
import { RECEIPT_STATUS_META } from "@/lib/constants";
import { formatRupiah, formatDateID } from "@/lib/format";
import { extractApiError } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

export default function AdminReceiptsPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("STAGING");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState([]);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [archiveReason, setArchiveReason] = useState("");
  const [feedbackMsg, setFeedbackMsg] = useState("");

  const listQuery = useQuery({
    queryKey: ["admin-receipts", status, q, page],
    queryFn: () =>
      receiptService.listAdminReceipts({
        status,
        ...(q ? { q } : {}),
        page,
        limit: 20,
      }),
  });

  const publishMutation = useMutation({
    mutationFn: (ids) => receiptService.publishAdminReceipts(ids),
    onSuccess: (res) => {
      setFeedbackMsg(
        `${res.published_count} Nota Kas berhasil dipublikasikan.`,
      );
      setSelectedIds([]);
      queryClient.invalidateQueries({ queryKey: ["admin-receipts"] });
    },
    onError: (err) => setFeedbackMsg(extractApiError(err).display),
  });

  const archiveMutation = useMutation({
    mutationFn: ({ id, reason }) =>
      receiptService.archiveAdminReceipt(id, reason),
    onSuccess: () => {
      setArchiveTarget(null);
      setArchiveReason("");
      setFeedbackMsg("Nota Kas berhasil diarsipkan.");
      queryClient.invalidateQueries({ queryKey: ["admin-receipts"] });
    },
  });

  const rows = listQuery.data?.data || [];

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < 100
          ? [...prev, id]
          : prev,
    );
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-hairline pb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink-primary">
            Manajemen Nota Kas
          </h1>
          <p className="text-sm text-ink-secondary mt-0.5">
            Verifikasi draf STAGING, publikasi massal (maks. 100 ID), dan
            pengarsipan aman.
          </p>
        </div>
        <Link
          to="/admin/nota-kas/baru"
          className="inline-flex items-center gap-2 bg-navy text-ink-inverse text-sm font-medium px-4 py-2 rounded-[2px] hover:bg-navy-hover"
        >
          <Plus className="w-4 h-4" /> Input Nota Kas Baru
        </Link>
      </div>

      {/* Status Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline">
        <div className="flex gap-6 text-sm">
          {["STAGING", "PUBLISHED", "ARCHIVED"].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setStatus(tab);
                setSelectedIds([]);
                setPage(1);
              }}
              className={`pb-2.5 border-b-2 font-semibold cursor-pointer ${
                status === tab
                  ? "border-gold text-navy"
                  : "border-transparent text-ink-muted"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 pb-2">
          <Input
            placeholder="Cari SP2D, judul, vendor..."
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            className="w-56"
          />
          {status === "STAGING" && selectedIds.length > 0 && (
            <Button
              size="sm"
              disabled={publishMutation.isPending}
              onClick={() => publishMutation.mutate(selectedIds)}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              Publikasikan ({selectedIds.length})
            </Button>
          )}
        </div>
      </div>

      {feedbackMsg && (
        <p className="text-xs font-medium text-navy bg-navy-soft px-3 py-2 rounded-[2px]">
          {feedbackMsg}
        </p>
      )}

      {listQuery.isLoading && <EditorialSkeleton rows={5} />}
      {listQuery.isError && (
        <ErrorState error={listQuery.error} onRetry={listQuery.refetch} />
      )}
      {rows.length === 0 && !listQuery.isLoading && (
        <EmptyState title={`Tidak ada Nota Kas berstatus ${status}`} />
      )}

      {rows.length > 0 && (
        <div className="overflow-x-auto bg-pure-white border border-hairline rounded-[4px]">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-ink-primary text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/50">
                {status === "STAGING" && <th className="py-3 px-3 w-10"></th>}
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
                  className: "bg-surface-subtle",
                };
                return (
                  <tr key={r.id} className="hover:bg-surface-subtle/40">
                    {status === "STAGING" && (
                      <td className="py-3 px-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(r.id)}
                          onChange={() => toggleSelect(r.id)}
                          className="accent-navy"
                        />
                      </td>
                    )}
                    <td className="py-3 px-4">
                      <p className="font-mono text-xs text-navy font-semibold">
                        {r.sp2d_number}
                      </p>
                      <p className="font-medium text-ink-primary">{r.title}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-ink-secondary">
                      <p>{r.opd_name}</p>
                      <p className="text-ink-muted">{r.vendor_name}</p>
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {formatDateID(r.transaction_date)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                      {formatRupiah(r.total_amount)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 text-[10px] font-semibold rounded-[2px] ${meta.className}`}
                      >
                        {meta.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {r.status !== "ARCHIVED" && (
                        <div className="inline-flex items-center gap-2">
                          <Link
                            to={`/admin/nota-kas/${r.id}/edit`}
                            state={{ receipt: r }}
                            className="inline-flex items-center gap-1 text-xs font-medium text-navy hover:underline"
                          >
                            <Pencil className="w-3 h-3" /> Edit
                          </Link>
                          <button
                            type="button"
                            onClick={() => setArchiveTarget(r)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-anomaly-high hover:underline cursor-pointer"
                          >
                            <Archive className="w-3 h-3" /> Arsip
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Pagination metadata={listQuery.data?.metadata} onPageChange={setPage} />

      <Modal
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title="Arsipkan Nota Kas"
        subtitle="Data tidak dihapus permanen (soft-delete) dan tercatat pada log audit immutable."
      >
        <div className="space-y-4">
          <p className="text-sm text-ink-secondary">
            Anda akan mengarsipkan <strong>{archiveTarget?.title}</strong> (
            {archiveTarget?.sp2d_number}).
          </p>
          <Textarea
            label="Alasan Pengarsipan (opsional)"
            value={archiveReason}
            onChange={(e) => setArchiveReason(e.target.value)}
            rows={2}
          />
          <div className="flex justify-end gap-2">
            <Button variant="subtle" onClick={() => setArchiveTarget(null)}>
              Batal
            </Button>
            <Button
              variant="danger"
              disabled={archiveMutation.isPending}
              onClick={() =>
                archiveMutation.mutate({
                  id: archiveTarget.id,
                  reason: archiveReason.trim(),
                })
              }
            >
              Arsipkan
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
