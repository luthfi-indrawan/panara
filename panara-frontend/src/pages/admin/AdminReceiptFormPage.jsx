import React, { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Plus, Trash2, ShieldCheck } from "lucide-react";
import { receiptService } from "@/services/receipt.service";
import { FISCAL_YEARS, BUDGET_CYCLES } from "@/lib/constants";
import { formatRupiah, multiplyLineItem } from "@/lib/format";
import { extractApiError } from "@/lib/utils";
import { Input, Select } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

const EMPTY_ITEM = {
  kbki_code: "",
  item_name: "",
  qty: "1.0000",
  unit: "Unit",
  unit_price: "0.00",
};

export default function AdminReceiptFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const location = useLocation();
  const navigate = useNavigate();

  const initialFromState = location.state?.receipt || null;
  const [form, setForm] = useState({
    fiscal_year: initialFromState?.fiscal_year || 2026,
    budget_cycle: initialFromState?.budget_cycle || "MURNI",
    sp2d_number: initialFromState?.sp2d_number || "",
    rup_code: initialFromState?.rup_code || "",
    opd_name: initialFromState?.opd_name || "",
    title: initialFromState?.title || "",
    vendor_name: initialFromState?.vendor_name || "",
    vendor_npwp: "",
    transaction_date: initialFromState?.transaction_date || "2026-12-01",
    payment_status: initialFromState?.payment_status || "LUNAS",
    publish_immediately: false,
  });

  const [items, setItems] = useState(
    initialFromState?.items?.length
      ? initialFromState.items
      : [{ ...EMPTY_ITEM }],
  );
  const [errorMsg, setErrorMsg] = useState("");

  // Fallback jika refresh halaman edit untuk Nota Kas PUBLISHED (celah API Contract #2)
  const fallbackQuery = useQuery({
    queryKey: ["receipt-edit-fallback", id],
    queryFn: () => receiptService.getReceiptDetail(id),
    enabled: isEdit && !initialFromState,
    retry: false,
  });

  useEffect(() => {
    const r = fallbackQuery.data;
    if (r) {
      setForm({
        fiscal_year: r.fiscal_year,
        budget_cycle: r.budget_cycle,
        sp2d_number: r.sp2d_number || "",
        rup_code: r.rup_code || "",
        opd_name: r.opd_name || "",
        title: r.title || "",
        vendor_name: r.vendor_name || "",
        vendor_npwp: "",
        transaction_date: r.transaction_date || "",
        payment_status: r.payment_status || "LUNAS",
        publish_immediately: false,
      });
      if (r.items?.length) setItems(r.items);
    }
  }, [fallbackQuery.data]);

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        fiscal_year: Number(form.fiscal_year),
        items: items.map((it) => ({
          ...(it.id ? { id: it.id } : {}),
          kbki_code: it.kbki_code,
          item_name: it.item_name,
          qty: String(it.qty),
          unit: it.unit,
          unit_price: String(it.unit_price),
        })),
      };
      if (isEdit) return receiptService.updateAdminReceipt(id, payload);
      return receiptService.createAdminReceipt(payload);
    },
    onSuccess: () => navigate("/admin/nota-kas"),
    onError: (err) => setErrorMsg(extractApiError(err).display),
  });

  const grandTotal = items.reduce(
    (sum, it) => sum + Number(multiplyLineItem(it.qty, it.unit_price)),
    0,
  );

  const missingStagingOnRefresh =
    isEdit && !initialFromState && fallbackQuery.isError;

  return (
    <div className="max-w-4xl space-y-6">
      <Link
        to="/admin/nota-kas"
        className="inline-flex items-center gap-1.5 text-sm text-ink-secondary hover:text-navy"
      >
        <ArrowLeft className="w-4 h-4" /> Kembali ke Manajemen Nota Kas
      </Link>

      <div className="border-b border-hairline pb-4">
        <h1 className="text-2xl font-bold text-ink-primary">
          {isEdit ? "Edit Nota Kas" : "Input Nota Kas Manual"}
        </h1>
      </div>

      {missingStagingOnRefresh && (
        <div className="p-4 bg-anomaly-warn-bg border-l-2 border-anomaly-warn text-sm text-ink-primary rounded-[2px]">
          <p className="font-semibold">
            Data awal tidak tersedia setelah refresh halaman
          </p>
          <p className="text-xs text-ink-secondary mt-1">
            API contract saat ini belum menyediakan endpoint{" "}
            <code>GET /api/v1/admin/receipts/:id</code> untuk draf{" "}
            <code>STAGING</code>/<code>ARCHIVED</code>. Silakan buka halaman
            edit melalui tombol <strong>Edit</strong> di daftar{" "}
            <Link to="/admin/nota-kas" className="underline text-navy">
              Manajemen Nota Kas
            </Link>
            .
          </p>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setErrorMsg("");
          mutation.mutate();
        }}
        className="space-y-6"
      >
        <div className="bg-pure-white border border-hairline rounded-[4px] p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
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
            label="Siklus"
            value={form.budget_cycle}
            onChange={(e) =>
              setForm((f) => ({ ...f, budget_cycle: e.target.value }))
            }
          >
            {BUDGET_CYCLES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </Select>
          <Input
            label="Nomor SP2D"
            required
            value={form.sp2d_number}
            onChange={(e) =>
              setForm((f) => ({ ...f, sp2d_number: e.target.value }))
            }
          />
          <Input
            label="Kode RUP"
            value={form.rup_code}
            onChange={(e) =>
              setForm((f) => ({ ...f, rup_code: e.target.value }))
            }
          />
          <Input
            label="Nama OPD"
            required
            value={form.opd_name}
            onChange={(e) =>
              setForm((f) => ({ ...f, opd_name: e.target.value }))
            }
          />
          <Input
            label="Tanggal Transaksi"
            type="date"
            required
            value={form.transaction_date}
            onChange={(e) =>
              setForm((f) => ({ ...f, transaction_date: e.target.value }))
            }
          />
          <div className="sm:col-span-2">
            <Input
              label="Judul Paket Pengadaan"
              required
              value={form.title}
              onChange={(e) =>
                setForm((f) => ({ ...f, title: e.target.value }))
              }
            />
          </div>
          <Input
            label="Nama Rekanan / Vendor"
            required
            value={form.vendor_name}
            onChange={(e) =>
              setForm((f) => ({ ...f, vendor_name: e.target.value }))
            }
          />
          <Input
            label="NPWP Vendor (opsional)"
            value={form.vendor_npwp}
            onChange={(e) =>
              setForm((f) => ({ ...f, vendor_npwp: e.target.value }))
            }
            hint="Sesuai UU PDP, backend langsung menyimpan hash SHA-256 dan membuang NPWP mentah."
          />
        </div>

        {/* Dynamic Line Items */}
        <div className="bg-pure-white border border-hairline rounded-[4px] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink-primary">
              Rincian Item Belanja
            </h2>
            <Button
              variant="subtle"
              size="sm"
              onClick={() => setItems((prev) => [...prev, { ...EMPTY_ITEM }])}
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Item
            </Button>
          </div>

          <div className="space-y-4">
            {items.map((it, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end border-b border-hairline pb-4"
              >
                <div className="sm:col-span-2">
                  <Input
                    label="Kode KBKI"
                    value={it.kbki_code}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, kbki_code: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </div>
                <div className="sm:col-span-4">
                  <Input
                    label="Nama Barang / Jasa"
                    required
                    value={it.item_name}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, item_name: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    label="Qty"
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    required
                    value={it.qty}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, qty: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </div>
                <div className="sm:col-span-1">
                  <Input
                    label="Sat."
                    required
                    value={it.unit}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, unit: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    label="Harga Satuan"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={it.unit_price}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, unit_price: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </div>
                <div className="sm:col-span-1 flex justify-end pb-2">
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="text-anomaly-high p-1 cursor-pointer"
                      aria-label="Hapus item"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2 text-sm">
            <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
              <ShieldCheck className="w-4 h-4 text-normal" />
              Harga akan dianalisis otomatis oleh Zone-Adjusted Price Reality
              Check.
            </span>
            <span className="font-mono font-bold text-lg text-navy tabular-nums">
              Total: {formatRupiah(grandTotal)}
            </span>
          </div>
        </div>

        {!isEdit && (
          <label className="flex items-center gap-2 text-sm text-ink-primary cursor-pointer">
            <input
              type="checkbox"
              checked={form.publish_immediately}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  publish_immediately: e.target.checked,
                }))
              }
              className="accent-navy"
            />
            Langsung publikasikan ke portal warga (PUBLISHED)
          </label>
        )}

        {errorMsg && <p className="text-xs text-anomaly-high">{errorMsg}</p>}

        <div className="flex gap-3">
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending
              ? "Menyimpan..."
              : isEdit
                ? "Simpan Koreksi"
                : "Simpan Nota Kas"}
          </Button>
          <Button variant="subtle" onClick={() => navigate("/admin/nota-kas")}>
            Batal
          </Button>
        </div>
      </form>
    </div>
  );
}
