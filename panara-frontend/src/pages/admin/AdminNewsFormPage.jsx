import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { newsService } from "@/services/news.service";
import { receiptService } from "@/services/receipt.service";
import { FISCAL_YEARS } from "@/lib/constants";
import { extractApiError } from "@/lib/utils";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

export default function AdminNewsFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const location = useLocation();
  const navigate = useNavigate();

  const fromState = location.state?.article || null;
  const [form, setForm] = useState({
    fiscal_year: fromState?.fiscal_year || 2026,
    title: fromState?.title || "",
    summary: fromState?.summary || "",
    content: fromState?.content || "",
    cover_image_url: fromState?.cover_image_url || "",
    status: fromState?.status || "DRAFT",
    receipt_ids: fromState?.linked_receipts?.map((r) => r.id) || [],
  });
  const [errorMsg, setErrorMsg] = useState("");

  // Fallback jika refresh halaman edit berita (celah API Contract #3)
  const fallbackQuery = useQuery({
    queryKey: ["news-edit-fallback", fromState?.slug],
    queryFn: () => newsService.getNewsDetail(fromState.slug),
    enabled: isEdit && Boolean(fromState?.slug) && !fromState?.content,
    retry: false,
  });

  useEffect(() => {
    const a = fallbackQuery.data;
    if (a) {
      setForm({
        fiscal_year: a.fiscal_year,
        title: a.title || "",
        summary: a.summary || "",
        content: a.content || "",
        cover_image_url: a.cover_image_url || "",
        status: a.status || "PUBLISHED",
        receipt_ids: a.linked_receipts?.map((r) => r.id) || [],
      });
    }
  }, [fallbackQuery.data]);

  const ownReceiptsQuery = useQuery({
    queryKey: ["admin-news-receipt-picker"],
    queryFn: () =>
      receiptService.listAdminReceipts({ status: "PUBLISHED", limit: 50 }),
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        fiscal_year: Number(form.fiscal_year),
      };
      if (isEdit) return newsService.updateAdminNews(id, payload);
      return newsService.createAdminNews(payload);
    },
    onSuccess: () => navigate("/admin/berita"),
    onError: (err) => setErrorMsg(extractApiError(err).display),
  });

  const toggleReceipt = (rid) => {
    setForm((f) => ({
      ...f,
      receipt_ids: f.receipt_ids.includes(rid)
        ? f.receipt_ids.filter((x) => x !== rid)
        : [...f.receipt_ids, rid],
    }));
  };

  return (
    <div className="max-w-3xl space-y-6">
      <Link
        to="/admin/berita"
        className="inline-flex items-center gap-1.5 text-sm text-ink-secondary hover:text-navy"
      >
        <ArrowLeft className="w-4 h-4" /> Kembali ke Manajemen Berita
      </Link>

      <h1 className="text-2xl font-bold text-ink-primary">
        {isEdit ? "Edit Berita Anggaran" : "Tulis Berita Anggaran Baru"}
      </h1>

      {isEdit && !fromState && (
        <div className="p-4 bg-anomaly-warn-bg border-l-2 border-anomaly-warn text-xs text-ink-primary rounded-[2px]">
          API contract belum menyediakan <code>GET /api/v1/admin/news/:id</code>
          . Untuk menghindari kehilangan isi draf, buka editor melalui tombol{" "}
          <strong>Edit</strong> dari daftar{" "}
          <Link to="/admin/berita" className="underline text-navy">
            Manajemen Berita
          </Link>
          .
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setErrorMsg("");
          saveMutation.mutate();
        }}
        className="bg-pure-white border border-hairline rounded-[4px] p-6 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Tahun Anggaran"
            value={form.fiscal_year}
            onChange={(e) =>
              setForm((f) => ({ ...f, fiscal_year: e.target.value }))
            }
          >
            {FISCAL_YEARS.map((y) => (
              <option key={y} value={y}>
                TA {y}
              </option>
            ))}
          </Select>
          <Select
            label="Status Publikasi"
            value={form.status}
            onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
          >
            <option value="DRAFT">DRAFT</option>
            <option value="PUBLISHED">PUBLISHED</option>
            <option value="ARCHIVED">ARCHIVED</option>
          </Select>
        </div>

        <Input
          label="Judul Berita"
          required
          value={form.title}
          onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
        />
        <Input
          label="URL Gambar Sampul (https://, opsional)"
          type="url"
          value={form.cover_image_url}
          onChange={(e) =>
            setForm((f) => ({ ...f, cover_image_url: e.target.value }))
          }
        />
        <Textarea
          label="Ringkasan Singkat"
          required
          rows={2}
          value={form.summary}
          onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
        />
        <Textarea
          label="Isi Artikel (HTML aman / teks)"
          required
          rows={10}
          value={form.content}
          onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
          hint="Konten akan disanitasi dengan DOMPurify saat dirender di portal publik."
        />

        {/* Linked receipts picker */}
        <div className="pt-2 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.04em] text-ink-secondary">
            Tautkan Nota Kas Wilayah ({form.receipt_ids.length} dipilih)
          </p>
          <div className="max-h-48 overflow-y-auto border border-hairline rounded-[2px] divide-y divide-hairline">
            {(ownReceiptsQuery.data?.data || []).map((r) => (
              <label
                key={r.id}
                className="flex items-center gap-3 p-2.5 text-xs cursor-pointer hover:bg-surface-subtle/50"
              >
                <input
                  type="checkbox"
                  checked={form.receipt_ids.includes(r.id)}
                  onChange={() => toggleReceipt(r.id)}
                  className="accent-navy"
                />
                <span className="font-mono text-navy shrink-0">
                  {r.sp2d_number}
                </span>
                <span className="truncate">{r.title}</span>
              </label>
            ))}
          </div>
        </div>

        {errorMsg && <p className="text-xs text-anomaly-high">{errorMsg}</p>}
        <div className="flex gap-3 pt-2">
          <Button type="submit" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? "Menyimpan..." : "Simpan Berita"}
          </Button>
          <Button variant="subtle" onClick={() => navigate("/admin/berita")}>
            Batal
          </Button>
        </div>
      </form>
    </div>
  );
}
