import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { regionService } from "@/services/region.service";
import { formatDecimal } from "@/lib/format";
import { extractApiError } from "@/lib/utils";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { EditorialSkeleton, ErrorState } from "@/components/ui/States";

const IKK_REGEX = /^(?:0\.\d{1,4}|[1-9]\d?(?:\.\d{1,4})?|10(?:\.0{1,4})?)$/;

export default function AdminMasterIkkPage() {
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [ikkValue, setIkkValue] = useState("");
  const [bpsNote, setBpsNote] = useState("");
  const [errMsg, setErrMsg] = useState("");

  const listQuery = useQuery({
    queryKey: ["master-ikk-regions", q, page],
    queryFn: () =>
      regionService.listRegions({ ...(q ? { q } : {}), page, limit: 25 }),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      regionService.updateRegionIkk(editing.region_code, {
        ikk_index: ikkValue,
        bps_reference_note: bpsNote.trim() || undefined,
      }),
    onSuccess: () => {
      setEditing(null);
      setErrMsg("");
      queryClient.invalidateQueries({ queryKey: ["master-ikk-regions"] });
    },
    onError: (err) => setErrMsg(extractApiError(err).display),
  });

  const handleSave = (e) => {
    e.preventDefault();
    if (
      !IKK_REGEX.test(ikkValue) ||
      Number(ikkValue) <= 0 ||
      Number(ikkValue) > 10
    ) {
      setErrMsg(
        "Nilai IKK harus desimal positif (maks. 10.0000 dan maks. 4 angka di belakang koma).",
      );
      return;
    }
    updateMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-hairline pb-4">
        <h1 className="text-2xl font-bold text-ink-primary">
          Master IKK Wilayah (BPS)
        </h1>
        <p className="text-sm text-ink-secondary mt-0.5">
          Khusus Admin Pemerintah Pusat (00) untuk memperbarui Indeks Kemahalan
          Konstruksi/Wilayah.
        </p>
      </div>

      <Input
        placeholder="Cari nama daerah atau kode Kemendagri..."
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(1);
        }}
        className="max-w-sm"
      />

      {listQuery.isLoading && <EditorialSkeleton rows={6} />}
      {listQuery.isError && (
        <ErrorState error={listQuery.error} onRetry={listQuery.refetch} />
      )}
      {listQuery.data?.data?.length > 0 && (
        <div className="overflow-x-auto bg-pure-white border border-hairline rounded-[4px]">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-ink-primary text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/50">
                <th className="py-3 px-4">Kode</th>
                <th className="py-3 px-4">Nama Wilayah</th>
                <th className="py-3 px-4">Level</th>
                <th className="py-3 px-4 text-right">IKK Index</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {listQuery.data.data.map((r) => (
                <tr key={r.region_code}>
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-navy">
                    {r.region_code}
                  </td>
                  <td className="py-3 px-4 font-medium">{r.name}</td>
                  <td className="py-3 px-4 text-xs text-ink-muted">
                    Level {r.level}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                    {formatDecimal(r.ikk_index, 4)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditing(r);
                        setIkkValue(String(r.ikk_index));
                        setBpsNote("");
                        setErrMsg("");
                      }}
                    >
                      <Pencil className="w-3.5 h-3.5" /> Ubah
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination metadata={listQuery.data?.metadata} onPageChange={setPage} />

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Perbarui IKK: ${editing?.name || ""}`}
        subtitle={`Kode wilayah: ${editing?.region_code || ""}`}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Nilai ikk_index (contoh: 1.0450)"
            required
            value={ikkValue}
            onChange={(e) => setIkkValue(e.target.value)}
          />
          <Input
            label="Catatan Referensi BPS (opsional)"
            placeholder="Publikasi IKK BPS Tahun 2026"
            value={bpsNote}
            onChange={(e) => setBpsNote(e.target.value)}
          />
          {errMsg && <p className="text-xs text-anomaly-high">{errMsg}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="subtle" onClick={() => setEditing(null)}>
              Batal
            </Button>
            <Button type="submit" disabled={updateMutation.isPending}>
              Simpan IKK
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
