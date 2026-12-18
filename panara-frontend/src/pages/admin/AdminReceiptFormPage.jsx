import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Plus,
  Trash2,
  ShieldCheck,
  Save,
  ReceiptText,
  Copy,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Lock,
  Globe,
  FileText,
  CheckCircle2,
} from "lucide-react";
import { receiptService } from "@/services/receipt.service";
import { FISCAL_YEARS, BUDGET_CYCLES } from "@/lib/constants";
import { formatRupiah, multiplyLineItem } from "@/lib/format";
import { extractApiError } from "@/lib/utils";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EditorialSkeleton } from "@/components/ui/States";

let itemKeySeq = 0;
const nextItemKey = () => {
  itemKeySeq += 1;
  return `receipt-item-${itemKeySeq}`;
};

const createEmptyItem = () => ({
  _key: nextItemKey(),
  kbki_code: "",
  item_name: "",
  qty: "1.0000",
  unit: "Unit",
  unit_price: "0.00",
});

const normalizeIncomingItem = (it) => ({
  _key: nextItemKey(),
  ...(it?.id ? { id: it.id } : {}),
  kbki_code: it?.kbki_code ?? "",
  item_name: it?.item_name ?? "",
  qty: it?.qty != null ? String(it.qty) : "1.0000",
  unit: it?.unit ?? "Unit",
  unit_price: it?.unit_price != null ? String(it.unit_price) : "0.00",
});

const normalizeDateInput = (val) => {
  if (!val) return "";
  return String(val).slice(0, 10);
};

const calcLineTotal = (qty, unitPrice) => {
  const qStr = String(qty ?? "").trim();
  const pStr = String(unitPrice ?? "").trim();
  if (!qStr || !pStr) return 0;
  const q = Number(qStr);
  const p = Number(pStr);
  if (!Number.isFinite(q) || !Number.isFinite(p) || q < 0 || p < 0) return 0;
  const raw = Number(multiplyLineItem(qStr, pStr));
  return Number.isFinite(raw) ? raw : 0;
};

const shortenId = (value) => {
  const s = String(value || "").trim();
  if (s.length <= 13) return s;
  return `${s.slice(0, 8)}…${s.slice(-4)}`;
};

const buildFormState = (src, isEdit) => ({
  fiscal_year: src?.fiscal_year || 2026,
  budget_cycle: src?.budget_cycle || "MURNI",
  sp2d_number: src?.sp2d_number || "",
  rup_code: src?.rup_code || "",
  opd_name: src?.opd_name || "",
  title: src?.title || "",
  vendor_name: src?.vendor_name || "",
  vendor_npwp: "",
  transaction_date: src?.transaction_date
    ? normalizeDateInput(src.transaction_date)
    : isEdit
      ? ""
      : "2026-12-01",
  payment_status: src?.payment_status || "LUNAS",
  publish_immediately: false,
});

export default function AdminReceiptFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const syncedIdRef = useRef(null);
  const isDirtyRef = useRef(false);

  const initialFromState = location.state?.receipt || null;
  const [form, setForm] = useState(() =>
    buildFormState(initialFromState, isEdit),
  );
  const [items, setItems] = useState(() =>
    initialFromState?.items?.length
      ? initialFromState.items.map(normalizeIncomingItem)
      : [createEmptyItem()],
  );
  const [errorMsg, setErrorMsg] = useState("");

  // Fallback jika refresh halaman edit untuk Nota Kas PUBLISHED (celah API Contract #2)
  const fallbackQuery = useQuery({
    queryKey: ["receipt-edit-fallback", id],
    queryFn: () => receiptService.getReceiptDetail(id),
    enabled: isEdit && !initialFromState,
    retry: false,
  });

  // Reset guard jika navigasi antar receipt ID berbeda
  useEffect(() => {
    setErrorMsg("");
    if (!id) {
      syncedIdRef.current = null;
      isDirtyRef.current = false;
    }
  }, [id]);

  // Sinkronkan data fallback sekali saja dan jangan timpa jika user sudah mulai mengetik
  useEffect(() => {
    const r = fallbackQuery.data;
    if (!r || !id) return;
    if (syncedIdRef.current === id || isDirtyRef.current) return;

    syncedIdRef.current = id;
    setForm(buildFormState(r, true));
    if (r.items?.length) {
      setItems(r.items.map(normalizeIncomingItem));
    }
  }, [fallbackQuery.data, id]);

  const updateField = (key, value) => {
    isDirtyRef.current = true;
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errorMsg) setErrorMsg("");
  };

  const updateItem = (itemKey, field, value) => {
    isDirtyRef.current = true;
    setItems((prev) =>
      prev.map((it) => (it._key === itemKey ? { ...it, [field]: value } : it)),
    );
    if (errorMsg) setErrorMsg("");
  };

  const handleAddItem = () => {
    isDirtyRef.current = true;
    setItems((prev) => [...prev, createEmptyItem()]);
    if (errorMsg) setErrorMsg("");
  };

  const handleDuplicateItem = (idx) => {
    isDirtyRef.current = true;
    setItems((prev) => {
      const src = prev[idx];
      if (!src) return prev;
      const copy = {
        _key: nextItemKey(),
        kbki_code: src.kbki_code,
        item_name: src.item_name,
        qty: src.qty,
        unit: src.unit,
        unit_price: src.unit_price,
      };
      return [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)];
    });
    if (errorMsg) setErrorMsg("");
  };

  const handleRemoveItem = (itemKey) => {
    isDirtyRef.current = true;
    setItems((prev) =>
      prev.length > 1 ? prev.filter((it) => it._key !== itemKey) : prev,
    );
    if (errorMsg) setErrorMsg("");
  };

  const mutation = useMutation({
    mutationFn: (payload) => {
      if (isEdit) return receiptService.updateAdminReceipt(id, payload);
      return receiptService.createAdminReceipt(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        predicate: (q) => {
          const k = String(q.queryKey?.[0] ?? "").toLowerCase();
          return (
            k.includes("receipt") ||
            k.includes("anomal") ||
            k.includes("dashboard")
          );
        },
      });
      navigate("/admin/nota-kas");
    },
    onError: (err) => setErrorMsg(extractApiError(err).display),
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    setErrorMsg("");

    const trimmedSp2d = form.sp2d_number.trim();
    const trimmedRup = form.rup_code.trim();
    const trimmedOpd = form.opd_name.trim();
    const trimmedTitle = form.title.trim();
    const trimmedVendor = form.vendor_name.trim();
    const trimmedNpwp = form.vendor_npwp.trim();
    const txDate = String(form.transaction_date || "").trim();

    if (!trimmedSp2d) {
      setErrorMsg("Nomor SP2D wajib diisi.");
      return;
    }
    if (!trimmedOpd) {
      setErrorMsg("Nama OPD wajib diisi.");
      return;
    }
    if (!txDate) {
      setErrorMsg("Tanggal transaksi wajib diisi.");
      return;
    }
    if (!trimmedTitle) {
      setErrorMsg("Judul paket pengadaan wajib diisi.");
      return;
    }
    if (!trimmedVendor) {
      setErrorMsg("Nama rekanan / vendor wajib diisi.");
      return;
    }
    if (items.length === 0) {
      setErrorMsg("Tambahkan minimal satu rincian item belanja.");
      return;
    }

    const normalizedItems = [];
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      const label = `Item #${String(i + 1).padStart(2, "0")}`;
      const itemName = String(it.item_name || "").trim();
      const unit = String(it.unit || "").trim();
      const qtyStr = String(it.qty ?? "").trim();
      const priceStr = String(it.unit_price ?? "").trim();
      const qtyNum = Number(qtyStr);
      const priceNum = Number(priceStr);

      if (!itemName) {
        setErrorMsg(`${label}: Nama barang / jasa wajib diisi.`);
        return;
      }
      if (!qtyStr || !Number.isFinite(qtyNum) || qtyNum <= 0) {
        setErrorMsg(`${label}: Qty harus berupa angka lebih besar dari 0.`);
        return;
      }
      if (!unit) {
        setErrorMsg(`${label}: Satuan wajib diisi.`);
        return;
      }
      if (!priceStr || !Number.isFinite(priceNum) || priceNum < 0) {
        setErrorMsg(`${label}: Harga satuan tidak valid (minimal 0).`);
        return;
      }

      normalizedItems.push({
        ...(it.id ? { id: it.id } : {}),
        kbki_code: String(it.kbki_code || "").trim(),
        item_name: itemName,
        qty: qtyStr,
        unit,
        unit_price: priceStr,
      });
    }

    const payload = {
      fiscal_year: Number(form.fiscal_year),
      budget_cycle: form.budget_cycle,
      sp2d_number: trimmedSp2d,
      rup_code: trimmedRup,
      opd_name: trimmedOpd,
      title: trimmedTitle,
      vendor_name: trimmedVendor,
      vendor_npwp: trimmedNpwp,
      transaction_date: txDate,
      payment_status: form.payment_status,
      publish_immediately: form.publish_immediately,
      items: normalizedItems,
    };

    mutation.mutate(payload);
  };

  const itemTotals = useMemo(
    () => items.map((it) => calcLineTotal(it.qty, it.unit_price)),
    [items],
  );

  const grandTotal = useMemo(
    () => itemTotals.reduce((sum, val) => sum + val, 0),
    [itemTotals],
  );

  const kbkiFilledCount = useMemo(
    () => items.filter((it) => String(it.kbki_code || "").trim()).length,
    [items],
  );

  const zeroPriceCount = useMemo(
    () =>
      items.filter((it) => {
        const s = String(it.unit_price ?? "").trim();
        const n = Number(s);
        return s !== "" && Number.isFinite(n) && n === 0;
      }).length,
    [items],
  );

  const cycleLabel =
    BUDGET_CYCLES.find((c) => c.value === form.budget_cycle)?.label ||
    form.budget_cycle;

  const missingStagingOnRefresh =
    isEdit && !initialFromState && fallbackQuery.isError;
  const isFallbackLoading =
    isEdit && !initialFromState && fallbackQuery.isLoading;

  return (
    <div className="space-y-6 pb-8">
      {/* Back Link */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/admin/nota-kas"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary hover:text-navy transition"
        >
          <ArrowLeft className="w-4 h-4" /> Kembali ke Manajemen Nota Kas
        </Link>
        {isEdit && id && (
          <span className="text-[11px] font-mono text-ink-muted">
            ID: {shortenId(id)}
          </span>
        )}
      </div>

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
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[#F3D58D]">
                <ReceiptText className="w-3 h-3" />
                {isEdit ? "Mode Koreksi" : "Input Manual"}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/75 font-mono">
                TA {form.fiscal_year} · {cycleLabel}
              </span>
              <Badge variant="normal" className="font-mono text-[10.5px]">
                {form.payment_status}
              </Badge>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {isEdit ? "Edit Nota Kas" : "Input Nota Kas Manual"}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/80 font-mono">
              <span>{items.length} baris item</span>
              <span>Total: {formatRupiah(grandTotal)}</span>
              {form.sp2d_number.trim() && (
                <span className="truncate max-w-[260px]">
                  SP2D: {form.sp2d_number.trim()}
                </span>
              )}
            </div>
          </div>

          <Button
            type="button"
            variant="subtle"
            size="sm"
            onClick={() => navigate("/admin/nota-kas")}
            disabled={mutation.isPending}
            className="bg-white/10 border-white/25 text-white hover:bg-white/20 shrink-0 self-start sm:self-end"
          >
            Batal
          </Button>
        </div>
      </header>

      {/* Fallback Warning (celah API Contract #2) */}
      {missingStagingOnRefresh && (
        <div
          role="alert"
          className="p-4 rounded-[6px] border border-amber-300 bg-amber-50/80 flex items-start gap-3 text-xs text-ink-primary"
        >
          <AlertTriangle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
          <div className="space-y-1 leading-relaxed">
            <p className="font-semibold text-amber-900">
              Data awal tidak tersedia setelah refresh halaman
            </p>
            <p className="text-amber-900/85">
              API contract saat ini belum menyediakan endpoint{" "}
              <code className="font-mono bg-white/80 px-1 py-0.5 rounded-[2px] border border-amber-200">
                GET /api/v1/admin/receipts/:id
              </code>{" "}
              untuk draf{" "}
              <code className="font-mono bg-white/80 px-1 py-0.5 rounded-[2px] border border-amber-200">
                STAGING
              </code>
              /
              <code className="font-mono bg-white/80 px-1 py-0.5 rounded-[2px] border border-amber-200">
                ARCHIVED
              </code>
              . Silakan buka halaman edit melalui tombol <strong>Edit</strong>{" "}
              di daftar{" "}
              <Link
                to="/admin/nota-kas"
                className="underline font-semibold text-navy"
              >
                Manajemen Nota Kas
              </Link>
              .
            </p>
          </div>
        </div>
      )}

      {/* Fallback Loading State */}
      {isFallbackLoading && (
        <div className="bg-pure-white border border-hairline rounded-[6px] p-5 space-y-2">
          <p className="text-xs font-medium text-ink-secondary inline-flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-navy" />
            Memuat rincian Nota Kas dari server...
          </p>
          <EditorialSkeleton rows={4} />
        </div>
      )}

      {/* Main Workbench Form (8 : 4) */}
      <form
        noValidate
        onSubmit={handleSubmit}
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
      >
        {/* Left Column: Document Identity & Dynamic Line Items */}
        <div className="lg:col-span-8 space-y-5">
          {/* Card 1: Identitas Dokumen & Rekanan */}
          <section className="bg-pure-white border border-hairline rounded-[6px] p-5 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
            <div className="border-b border-hairline pb-3">
              <h2 className="text-base font-bold text-ink-primary flex items-center gap-2">
                <FileText className="w-4 h-4 text-gold" />
                Identitas Dokumen &amp; Rekanan
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Lengkapi nomor administrasi SP2D, satuan kerja (OPD), tanggal
                transaksi, dan identitas penyedia.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="receipt-fiscal-year"
                  className="block text-xs font-semibold uppercase tracking-[0.04em] text-ink-secondary mb-1"
                >
                  Tahun Anggaran
                </label>
                <select
                  id="receipt-fiscal-year"
                  value={form.fiscal_year}
                  disabled={mutation.isPending}
                  onChange={(e) => updateField("fiscal_year", e.target.value)}
                  className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm font-mono text-ink-primary focus:outline-none focus:border-navy disabled:opacity-60"
                >
                  {FISCAL_YEARS.map((y) => (
                    <option key={y} value={y}>
                      TA {y}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="receipt-budget-cycle"
                  className="block text-xs font-semibold uppercase tracking-[0.04em] text-ink-secondary mb-1"
                >
                  Siklus Anggaran
                </label>
                <select
                  id="receipt-budget-cycle"
                  value={form.budget_cycle}
                  disabled={mutation.isPending}
                  onChange={(e) => updateField("budget_cycle", e.target.value)}
                  className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm text-ink-primary focus:outline-none focus:border-navy disabled:opacity-60"
                >
                  {BUDGET_CYCLES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <Input
                label="Nomor SP2D"
                required
                disabled={mutation.isPending}
                placeholder="Contoh: SP2D/2026/001"
                value={form.sp2d_number}
                onChange={(e) => updateField("sp2d_number", e.target.value)}
                className="font-mono"
              />
              <Input
                label="Kode RUP (opsional)"
                disabled={mutation.isPending}
                placeholder="Contoh: RUP-12345678"
                value={form.rup_code}
                onChange={(e) => updateField("rup_code", e.target.value)}
                className="font-mono"
              />
              <Input
                label="Nama OPD"
                required
                disabled={mutation.isPending}
                placeholder="Contoh: Dinas Pekerjaan Umum"
                value={form.opd_name}
                onChange={(e) => updateField("opd_name", e.target.value)}
              />
              <Input
                label="Tanggal Transaksi"
                type="date"
                required
                disabled={mutation.isPending}
                value={form.transaction_date}
                onChange={(e) =>
                  updateField("transaction_date", e.target.value)
                }
                className="font-mono"
              />

              <div className="sm:col-span-2">
                <Input
                  label="Judul Paket Pengadaan"
                  required
                  disabled={mutation.isPending}
                  placeholder="Contoh: Pengadaan Perangkat Komputer Laboratorium"
                  value={form.title}
                  onChange={(e) => updateField("title", e.target.value)}
                />
              </div>

              <Input
                label="Nama Rekanan / Vendor"
                required
                disabled={mutation.isPending}
                placeholder="Contoh: CV Mitra Karya Sejahtera"
                value={form.vendor_name}
                onChange={(e) => updateField("vendor_name", e.target.value)}
              />

              <div className="space-y-1">
                <Input
                  label="NPWP Vendor (opsional)"
                  disabled={mutation.isPending}
                  placeholder={
                    isEdit
                      ? "Kosongkan jika tidak mengubah NPWP"
                      : "01.234.567.8-901.000"
                  }
                  value={form.vendor_npwp}
                  onChange={(e) => updateField("vendor_npwp", e.target.value)}
                  className="font-mono"
                />
                <p className="text-[11px] text-ink-muted inline-flex items-start gap-1 leading-relaxed">
                  <Lock className="w-3 h-3 mt-0.5 shrink-0 text-spent" />
                  <span>
                    Sesuai UU PDP, backend langsung menyimpan hash SHA-256 dan
                    membuang NPWP mentah.
                  </span>
                </p>
              </div>
            </div>
          </section>

          {/* Card 2: Dynamic Line Items */}
          <section className="bg-pure-white border border-hairline rounded-[6px] p-5 sm:p-6 space-y-4 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
              <div>
                <h2 className="text-base font-bold text-ink-primary flex items-center gap-2">
                  <ReceiptText className="w-4 h-4 text-gold" />
                  Rincian Item Belanja
                  <Badge variant="navy" className="font-mono tabular-nums">
                    {items.length} item
                  </Badge>
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Sertakan Kode KBKI bila tersedia agar pembandingan harga acuan
                  wilayah lebih akurat.
                </p>
              </div>

              <Button
                type="button"
                variant="subtle"
                size="sm"
                disabled={mutation.isPending}
                onClick={handleAddItem}
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Item
              </Button>
            </div>

            <div className="space-y-3.5">
              {items.map((it, idx) => {
                const lineTotal = itemTotals[idx] ?? 0;
                const priceNum = Number(String(it.unit_price ?? "").trim());
                const isZeroPrice =
                  String(it.unit_price ?? "").trim() !== "" &&
                  Number.isFinite(priceNum) &&
                  priceNum === 0;

                return (
                  <div
                    key={it._key}
                    className="rounded-[5px] border border-hairline bg-surface-subtle/30 p-4 space-y-3.5"
                  >
                    {/* Item card header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-dashed border-border-strong/70">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex px-2 py-0.5 rounded-[3px] bg-navy text-white font-mono text-[11px] font-bold">
                          #{String(idx + 1).padStart(2, "0")}
                        </span>
                        {it.kbki_code?.trim() && (
                          <span className="px-2 py-0.5 rounded-[3px] bg-navy/5 border border-navy/10 font-mono text-[10.5px] font-semibold text-navy">
                            KBKI {it.kbki_code.trim()}
                          </span>
                        )}
                        {it.id && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-spent/25 font-mono text-[10px] font-semibold text-spent">
                            Tersimpan
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-navy tabular-nums mr-1">
                          {formatRupiah(lineTotal)}
                        </span>
                        <button
                          type="button"
                          disabled={mutation.isPending}
                          onClick={() => handleDuplicateItem(idx)}
                          title="Duplikat baris item ini"
                          aria-label={`Duplikat item ${idx + 1}`}
                          className="h-7 w-7 rounded-[3px] border border-hairline bg-pure-white text-ink-muted hover:text-navy hover:border-navy/40 inline-flex items-center justify-center transition cursor-pointer disabled:opacity-50"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {items.length > 1 && (
                          <button
                            type="button"
                            disabled={mutation.isPending}
                            onClick={() => handleRemoveItem(it._key)}
                            title="Hapus baris item"
                            aria-label={`Hapus item ${idx + 1}`}
                            className="h-7 w-7 rounded-[3px] border border-hairline bg-pure-white text-ink-muted hover:text-anomaly-high hover:border-anomaly-high/40 inline-flex items-center justify-center transition cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Row 1: Name, KBKI, Unit */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-6">
                        <Input
                          label="Nama Barang / Jasa"
                          required
                          disabled={mutation.isPending}
                          placeholder="Contoh: Laptop Kerja Core i5"
                          value={it.item_name}
                          onChange={(e) =>
                            updateItem(it._key, "item_name", e.target.value)
                          }
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <Input
                          label="Kode KBKI (opsional)"
                          disabled={mutation.isPending}
                          placeholder="Contoh: 45220"
                          value={it.kbki_code}
                          onChange={(e) =>
                            updateItem(it._key, "kbki_code", e.target.value)
                          }
                          className="font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          label="Satuan"
                          required
                          disabled={mutation.isPending}
                          placeholder="Unit"
                          value={it.unit}
                          onChange={(e) =>
                            updateItem(it._key, "unit", e.target.value)
                          }
                        />
                      </div>
                    </div>

                    {/* Row 2: Qty, Unit Price, Subtotal Box */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-4">
                        <Input
                          label="Qty"
                          type="number"
                          step="0.0001"
                          min="0.0001"
                          required
                          disabled={mutation.isPending}
                          value={it.qty}
                          onChange={(e) =>
                            updateItem(it._key, "qty", e.target.value)
                          }
                          className="font-mono"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <Input
                          label="Harga Satuan (Rp)"
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          disabled={mutation.isPending}
                          value={it.unit_price}
                          onChange={(e) =>
                            updateItem(it._key, "unit_price", e.target.value)
                          }
                          className="font-mono"
                        />
                      </div>
                      <div className="sm:col-span-4">
                        <span className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1">
                          Subtotal Baris
                        </span>
                        <div className="h-10 px-3 rounded-[3px] border border-hairline bg-pure-white flex items-center justify-end font-mono text-sm font-bold text-navy tabular-nums">
                          {formatRupiah(lineTotal)}
                        </div>
                      </div>
                    </div>

                    {isZeroPrice && (
                      <p className="text-[11px] text-amber-800 inline-flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        Harga satuan masih Rp 0 — pastikan sudah sesuai dokumen
                        nota.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-hairline flex flex-wrap items-center justify-between gap-3">
              <Button
                type="button"
                variant="subtle"
                size="sm"
                disabled={mutation.isPending}
                onClick={handleAddItem}
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Item Lainnya
              </Button>
              <div className="text-right">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                  Grand Total Nota Kas
                </p>
                <p className="font-mono font-bold text-lg text-navy tabular-nums">
                  {formatRupiah(grandTotal)}
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Right Column: Sticky Receipt Summary & Actions */}
        <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-6">
          {/* Receipt-style Summary Card */}
          <section className="bg-pure-white border border-hairline border-t-4 border-t-navy rounded-[6px] p-5 space-y-4 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-dashed border-border-strong">
              <h2 className="text-sm font-bold text-ink-primary">
                Ringkasan Nota Kas
              </h2>
              <Badge variant="normal" className="font-mono text-[10px]">
                {form.payment_status}
              </Badge>
            </div>

            <dl className="space-y-2 text-xs pb-3 border-b border-dashed border-border-strong">
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted shrink-0">TA / Siklus</dt>
                <dd className="font-mono font-semibold text-ink-primary text-right">
                  {form.fiscal_year} / {form.budget_cycle}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted shrink-0">No. SP2D</dt>
                <dd className="font-mono font-semibold text-navy text-right truncate">
                  {form.sp2d_number.trim() || "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted shrink-0">Kode RUP</dt>
                <dd className="font-mono text-ink-secondary text-right truncate">
                  {form.rup_code.trim() || "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted shrink-0">Tanggal</dt>
                <dd className="font-mono text-ink-secondary text-right">
                  {form.transaction_date || "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted shrink-0">OPD</dt>
                <dd className="text-ink-primary text-right truncate">
                  {form.opd_name.trim() || "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted shrink-0">Vendor</dt>
                <dd className="text-ink-primary text-right truncate">
                  {form.vendor_name.trim() || "—"}
                </dd>
              </div>
              {form.vendor_npwp.trim() && (
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-muted shrink-0">NPWP</dt>
                  <dd className="font-mono text-[11px] text-spent text-right">
                    Akan di-hash SHA-256
                  </dd>
                </div>
              )}
            </dl>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">Baris Item Belanja</span>
                <span className="font-mono font-semibold text-ink-primary tabular-nums">
                  {items.length} item
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-ink-muted">Item Ber-KBKI</span>
                <span className="font-mono text-ink-secondary tabular-nums">
                  {kbkiFilledCount} / {items.length}
                </span>
              </div>
            </div>

            <div className="p-3.5 rounded-[4px] bg-navy/[0.04] border border-navy/10 space-y-1">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Total Nilai Nota
              </p>
              <p className="text-xl font-bold font-mono tabular-nums text-navy">
                {formatRupiah(grandTotal)}
              </p>
              {zeroPriceCount > 0 && (
                <p className="text-[11px] text-amber-800 inline-flex items-center gap-1 pt-0.5">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  {zeroPriceCount} item bernilai Rp 0
                </p>
              )}
            </div>

            {!isEdit && (
              <label
                className={`flex items-start gap-2.5 p-3 rounded-[4px] border text-xs cursor-pointer transition ${
                  form.publish_immediately
                    ? "bg-emerald-50/70 border-spent/35 text-ink-primary"
                    : "bg-surface-subtle/50 border-hairline text-ink-secondary hover:border-border-strong"
                }`}
              >
                <input
                  type="checkbox"
                  checked={form.publish_immediately}
                  disabled={mutation.isPending}
                  onChange={(e) =>
                    updateField("publish_immediately", e.target.checked)
                  }
                  className="accent-navy mt-0.5 shrink-0"
                />
                <div className="space-y-0.5">
                  <span className="font-semibold text-ink-primary inline-flex items-center gap-1">
                    {form.publish_immediately ? (
                      <Globe className="w-3.5 h-3.5 text-spent" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-ink-muted" />
                    )}
                    Langsung publikasikan (PUBLISHED)
                  </span>
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    {form.publish_immediately
                      ? "Nota kas langsung tayang di portal publik setelah tersimpan."
                      : "Jika tidak dicentang, nota disimpan sebagai draf sebelum dipublikasikan."}
                  </p>
                </div>
              </label>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 px-3 py-2.5 rounded-[4px] border border-anomaly-high/30 bg-rose-50 text-xs text-anomaly-high"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-hairline">
              <Button
                type="submit"
                disabled={mutation.isPending}
                className="w-full justify-center"
              >
                {mutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Menyimpan...
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    {isEdit ? "Simpan Koreksi" : "Simpan Nota Kas"}
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="subtle"
                disabled={mutation.isPending}
                onClick={() => navigate("/admin/nota-kas")}
                className="w-full justify-center"
              >
                Batal
              </Button>
            </div>
          </section>

          {/* Info Box: Automated Price Check & Privacy */}
          <section className="bg-surface-subtle/70 border border-hairline rounded-[6px] p-4 space-y-3 text-xs text-ink-secondary">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-normal shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Harga setiap baris akan dianalisis otomatis oleh{" "}
                <strong className="text-ink-primary">
                  Zone-Adjusted Price Reality Check
                </strong>
                .
              </p>
            </div>
            <div className="flex items-start gap-2.5 pt-2.5 border-t border-hairline">
              <Lock className="w-4 h-4 text-navy shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                NPWP rekanan tidak pernah ditampilkan kembali dan tidak disimpan
                sebagai teks mentah di server.
              </p>
            </div>
          </section>
        </aside>
      </form>
    </div>
  );
}
