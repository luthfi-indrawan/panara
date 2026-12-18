import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Pencil,
  Search,
  Layers,
  AlertCircle,
  X,
  ArrowUpDown,
} from "lucide-react";
import { useRegionScope } from "@/hooks/useRegionScope";
import { budgetService } from "@/services/budget.service";
import { FISCAL_YEARS, BUDGET_CYCLES } from "@/lib/constants";
import { formatRupiahCompact, formatPercent } from "@/lib/format";
import { extractApiError } from "@/lib/utils";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

const formatRupiahExact = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return "Rp 0";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(num);
};

const getRowAbsorption = (row) => {
  const alloc = Number(row.allocated_amount) || 0;
  const spent = Number(row.spent_amount) || 0;
  if (
    row.absorption_rate != null &&
    Number.isFinite(Number(row.absorption_rate))
  ) {
    return Number(row.absorption_rate);
  }
  return alloc > 0 ? (spent / alloc) * 100 : 0;
};

const getAbsorptionStyle = (rate) => {
  if (rate > 100) {
    return { bar: "bg-anomaly-high", text: "text-anomaly-high" };
  }
  if (rate >= 75) {
    return { bar: "bg-spent", text: "text-spent" };
  }
  if (rate >= 45) {
    return { bar: "bg-gold", text: "text-[#8C6418]" };
  }
  return { bar: "bg-amber-600", text: "text-amber-700" };
};

export default function AdminBudgetsPage() {
  const { regionCode, levelLabel } = useRegionScope();
  const queryClient = useQueryClient();

  const [fiscalYear, setFiscalYear] = useState(2026);
  const [budgetCycle, setBudgetCycle] = useState("MURNI");
  const [page, setPage] = useState(1);

  const [searchQuery, setSearchQuery] = useState("");
  const [sortOption, setSortOption] = useState("sector_code:asc");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    sector_code: "",
    sector_name: "",
    allocated_amount: "",
    spent_amount: "",
  });
  const [formError, setFormError] = useState("");

  const listQuery = useQuery({
    queryKey: ["admin-budgets", regionCode, fiscalYear, budgetCycle, page],
    queryFn: () =>
      budgetService.listSectorBudgets({
        region_code: regionCode,
        fiscal_year: fiscalYear,
        budget_cycle: budgetCycle,
        page,
        limit: 20,
      }),
    enabled: Boolean(regionCode),
  });

  const rows = listQuery.data?.data || [];
  const metadata = listQuery.data?.metadata;
  const totalItems = metadata?.total_items ?? rows.length;
  const isPaginated = totalItems > rows.length;

  const processedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? rows.filter(
          (r) =>
            String(r.sector_code || "")
              .toLowerCase()
              .includes(q) ||
            String(r.sector_name || "")
              .toLowerCase()
              .includes(q),
        )
      : rows;

    const [field, dir] = sortOption.split(":");
    const mult = dir === "desc" ? -1 : 1;

    return [...filtered].sort((a, b) => {
      if (field === "sector_code") {
        return (
          String(a.sector_code || "").localeCompare(
            String(b.sector_code || ""),
            "id",
            { numeric: true },
          ) * mult
        );
      }
      if (field === "allocated_amount") {
        return (
          ((Number(a.allocated_amount) || 0) -
            (Number(b.allocated_amount) || 0)) *
          mult
        );
      }
      if (field === "absorption_rate") {
        return (getRowAbsorption(a) - getRowAbsorption(b)) * mult;
      }
      return 0;
    });
  }, [rows, searchQuery, sortOption]);

  const pageSummary = useMemo(() => {
    const allocated = rows.reduce(
      (sum, r) => sum + (Number(r.allocated_amount) || 0),
      0,
    );
    const spent = rows.reduce(
      (sum, r) => sum + (Number(r.spent_amount) || 0),
      0,
    );
    const remaining = Math.max(0, allocated - spent);
    const rate = allocated > 0 ? (spent / allocated) * 100 : 0;
    return { allocated, spent, remaining, rate };
  }, [rows]);

  const closeModal = () => {
    if (saveMutation.isPending) return;
    setModalOpen(false);
    setEditing(null);
    setFormError("");
    saveMutation.reset();
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      const cleanName = form.sector_name.trim();
      const cleanAllocated = String(form.allocated_amount).trim();
      const cleanSpent = String(form.spent_amount).trim();

      if (editing) {
        return budgetService.updateSectorBudget(editing.id, {
          sector_name: cleanName,
          allocated_amount: cleanAllocated,
          spent_amount: cleanSpent,
        });
      }
      return budgetService.upsertSectorBudget({
        fiscal_year: fiscalYear,
        budget_cycle: budgetCycle,
        sector_code: form.sector_code.trim(),
        sector_name: cleanName,
        allocated_amount: cleanAllocated,
        spent_amount: cleanSpent,
      });
    },
    onSuccess: () => {
      setModalOpen(false);
      setEditing(null);
      setFormError("");
      queryClient.invalidateQueries({ queryKey: ["admin-budgets"] });
      queryClient.invalidateQueries({ queryKey: ["admin-dashboard-macro"] });
    },
    onError: (err) => setFormError(extractApiError(err).display),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      sector_code: "",
      sector_name: "",
      allocated_amount: "",
      spent_amount: "",
    });
    setFormError("");
    saveMutation.reset();
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({
      sector_code: row.sector_code,
      sector_name: row.sector_name,
      allocated_amount: String(row.allocated_amount ?? ""),
      spent_amount: String(row.spent_amount ?? ""),
    });
    setFormError("");
    saveMutation.reset();
    setModalOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setFormError("");

    if (!editing && !form.sector_code.trim()) {
      setFormError("Kode sektor wajib diisi.");
      return;
    }
    if (!form.sector_name.trim()) {
      setFormError("Nama sektor wajib diisi.");
      return;
    }

    const rawAlloc = String(form.allocated_amount).trim();
    const rawSpent = String(form.spent_amount).trim();
    const alloc = Number(rawAlloc);
    const spent = Number(rawSpent);

    if (
      rawAlloc === "" ||
      rawSpent === "" ||
      !Number.isFinite(alloc) ||
      alloc < 0 ||
      !Number.isFinite(spent) ||
      spent < 0
    ) {
      setFormError("Nominal harus berupa angka nol atau lebih besar.");
      return;
    }
    if (spent > alloc) {
      setFormError(
        "Dana dibelanjakan tidak boleh melebihi dana disalurkan (pagu).",
      );
      return;
    }
    saveMutation.mutate();
  };

  // Preview kalkulasi langsung di dalam modal
  const hasAllocInput = String(form.allocated_amount).trim() !== "";
  const hasSpentInput = String(form.spent_amount).trim() !== "";
  const previewAlloc = Number(form.allocated_amount);
  const previewSpent = Number(form.spent_amount);
  const validPreviewNumbers =
    hasAllocInput &&
    hasSpentInput &&
    Number.isFinite(previewAlloc) &&
    Number.isFinite(previewSpent) &&
    previewAlloc >= 0 &&
    previewSpent >= 0;
  const previewRemaining = validPreviewNumbers
    ? previewAlloc - previewSpent
    : 0;
  const previewRate =
    validPreviewNumbers && previewAlloc > 0
      ? (previewSpent / previewAlloc) * 100
      : 0;
  const isOverBudgetPreview =
    validPreviewNumbers && previewSpent > previewAlloc;

  const selectedCycleLabel =
    BUDGET_CYCLES.find((c) => c.value === budgetCycle)?.label || budgetCycle;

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
        <div className="relative px-6 py-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[#F3D58D]">
                <Layers className="w-3 h-3" />
                {levelLabel ? `${levelLabel} · ` : ""}Kode {regionCode}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/75 font-mono">
                TA {fiscalYear} · {selectedCycleLabel}
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Manajemen Anggaran Sektor
            </h1>
          </div>

          <Button
            onClick={openCreate}
            className="bg-gold text-[#0F2544] hover:brightness-105 font-semibold border-0 shrink-0"
          >
            <Plus className="w-4 h-4" /> Tambah / Upsert Sektor
          </Button>
        </div>
      </header>

      {/* Summary Strip */}
      {!listQuery.isLoading && !listQuery.isError && rows.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-pure-white border border-hairline border-l-4 border-l-navy rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Total Pagu{isPaginated ? " (Hal. Ini)" : ""}
            </p>
            <p className="text-xl font-bold text-navy font-mono tabular-nums mt-1">
              {formatRupiahCompact(pageSummary.allocated)}
            </p>
          </div>
          <div className="bg-pure-white border border-hairline border-l-4 border-l-spent rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Total Realisasi{isPaginated ? " (Hal. Ini)" : ""}
            </p>
            <p className="text-xl font-bold text-spent font-mono tabular-nums mt-1">
              {formatRupiahCompact(pageSummary.spent)}
            </p>
          </div>
          <div className="bg-pure-white border border-hairline border-l-4 border-l-slate-300 rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Sisa Pagu{isPaginated ? " (Hal. Ini)" : ""}
            </p>
            <p className="text-xl font-bold text-ink-primary font-mono tabular-nums mt-1">
              {formatRupiahCompact(pageSummary.remaining)}
            </p>
          </div>
          <div className="bg-pure-white border border-hairline border-l-4 border-l-gold rounded-[4px] px-4 py-3.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Serapan{isPaginated ? " (Hal. Ini)" : ""}
              </p>
              <span className="text-[11px] font-mono text-ink-muted">
                {totalItems} pos
              </span>
            </div>
            <p className="text-xl font-bold text-ink-primary font-mono tabular-nums">
              {formatPercent(pageSummary.rate)}
            </p>
            <div className="h-1.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  getAbsorptionStyle(pageSummary.rate).bar
                }`}
                style={{
                  width: `${Math.max(0, Math.min(100, pageSummary.rate))}%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Filter & Search Toolbar (semua sejajar h-10) */}
      <div className="bg-pure-white border border-hairline rounded-[6px] p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-32">
            <label
              htmlFor="budget-year"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
            >
              Tahun
            </label>
            <select
              id="budget-year"
              value={fiscalYear}
              onChange={(e) => {
                setFiscalYear(Number(e.target.value));
                setPage(1);
              }}
              className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm font-mono text-ink-primary focus:outline-none focus:border-navy"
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
              htmlFor="budget-cycle"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
            >
              Siklus
            </label>
            <select
              id="budget-cycle"
              value={budgetCycle}
              onChange={(e) => {
                setBudgetCycle(e.target.value);
                setPage(1);
              }}
              className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm text-ink-primary focus:outline-none focus:border-navy"
            >
              {BUDGET_CYCLES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-nowrap items-end gap-3 w-full lg:w-auto">
          <div className="flex-1 min-w-0 lg:w-64 lg:flex-none">
            <label
              htmlFor="budget-search"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
            >
              Cari{isPaginated ? " (Halaman Ini)" : ""}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="budget-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Kode atau nama sektor..."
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

          <div className="w-44 shrink-0">
            <label
              htmlFor="budget-sort"
              className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
            >
              <ArrowUpDown className="w-3 h-3" /> Urutkan
            </label>
            <select
              id="budget-sort"
              value={sortOption}
              onChange={(e) => setSortOption(e.target.value)}
              className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm text-ink-primary focus:outline-none focus:border-navy"
            >
              <option value="sector_code:asc">Kode Sektor (A–Z)</option>
              <option value="allocated_amount:desc">Pagu Terbesar</option>
              <option value="absorption_rate:desc">Serapan Tertinggi</option>
              <option value="absorption_rate:asc">Serapan Terendah</option>
            </select>
          </div>
        </div>
      </div>

      {/* States & Table */}
      {listQuery.isLoading && <EditorialSkeleton rows={5} />}
      {listQuery.isError && (
        <ErrorState error={listQuery.error} onRetry={listQuery.refetch} />
      )}
      {!listQuery.isLoading && !listQuery.isError && rows.length === 0 && (
        <EmptyState
          title="Belum ada data sektor anggaran"
          description="Klik Tambah / Upsert Sektor untuk menambahkan pos anggaran pada tahun dan siklus ini."
          action={
            <Button onClick={openCreate}>
              <Plus className="w-4 h-4" /> Tambah Sektor Pertama
            </Button>
          }
        />
      )}

      {!listQuery.isLoading && !listQuery.isError && rows.length > 0 && (
        <div className="bg-pure-white border border-hairline rounded-[6px] overflow-hidden shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
          <div className="px-4 py-2.5 border-b border-hairline bg-surface-subtle/40 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span>
              Menampilkan{" "}
              <strong className="font-mono text-ink-primary">
                {processedRows.length}
              </strong>{" "}
              dari{" "}
              <strong className="font-mono text-ink-primary">
                {totalItems}
              </strong>{" "}
              pos anggaran
              {searchQuery && isPaginated
                ? " (pencarian pada halaman aktif)"
                : ""}
            </span>
            {searchQuery && processedRows.length === 0 && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="text-navy font-semibold hover:underline cursor-pointer"
              >
                Reset pencarian
              </button>
            )}
          </div>

          {processedRows.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <p className="text-sm font-semibold text-ink-primary">
                Sektor &ldquo;{searchQuery}&rdquo; tidak ditemukan
              </p>
              <p className="text-xs text-ink-muted mt-1">
                {isPaginated
                  ? "Coba kata kunci lain atau periksa halaman tabel berikutnya."
                  : "Coba ubah kata kunci pencarian Anda."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-ink-primary/80 text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/60">
                    <th className="py-3 px-4">Kode</th>
                    <th className="py-3 px-4">Nama Sektor</th>
                    <th className="py-3 px-4 text-right">Disalurkan</th>
                    <th className="py-3 px-4 text-right">Dibelanjakan</th>
                    <th className="py-3 px-4 text-right">Sisa Pagu</th>
                    <th className="py-3 px-4 w-44">Serapan</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline tabular-nums">
                  {processedRows.map((row) => {
                    const alloc = Number(row.allocated_amount) || 0;
                    const spent = Number(row.spent_amount) || 0;
                    const rem = alloc - spent;
                    const rate = getRowAbsorption(row);
                    const tone = getAbsorptionStyle(rate);

                    return (
                      <tr
                        key={row.id}
                        className="group hover:bg-surface-subtle/60 transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <span className="inline-flex px-2 py-0.5 rounded-[3px] bg-navy/5 border border-navy/10 font-mono text-xs font-semibold text-navy">
                            {row.sector_code}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-medium text-ink-primary">
                          {row.sector_name}
                        </td>
                        <td
                          className="py-3.5 px-4 text-right font-mono text-ink-primary"
                          title={formatRupiahExact(alloc)}
                        >
                          {formatRupiahCompact(alloc)}
                        </td>
                        <td
                          className="py-3.5 px-4 text-right font-mono text-spent font-medium"
                          title={formatRupiahExact(spent)}
                        >
                          {formatRupiahCompact(spent)}
                        </td>
                        <td
                          className={`py-3.5 px-4 text-right font-mono ${
                            rem < 0
                              ? "text-anomaly-high font-semibold"
                              : "text-ink-secondary"
                          }`}
                          title={formatRupiahExact(rem)}
                        >
                          {formatRupiahCompact(rem)}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="flex-1 h-2 rounded-full bg-slate-200/80 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${tone.bar}`}
                                style={{
                                  width: `${Math.max(0, Math.min(100, rate))}%`,
                                }}
                              />
                            </div>
                            <span
                              className={`w-12 text-right font-mono text-xs font-semibold shrink-0 ${tone.text}`}
                            >
                              {formatPercent(rate)}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => openEdit(row)}
                            className="text-navy hover:bg-navy/5"
                          >
                            <Pencil className="w-3.5 h-3.5" /> Edit
                          </Button>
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

      {!listQuery.isLoading && !listQuery.isError && rows.length > 0 && (
        <Pagination metadata={metadata} onPageChange={setPage} />
      )}

      {/* Modal Create / Edit */}
      <Modal
        open={modalOpen}
        onClose={closeModal}
        title={
          editing
            ? `Edit Sektor ${editing.sector_code}`
            : "Tambah / Upsert Pos Anggaran"
        }
        subtitle={`TA ${fiscalYear} · ${selectedCycleLabel} · Wilayah ${regionCode}`}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {!editing && (
            <div className="space-y-1">
              <Input
                label="Kode Sektor"
                placeholder="Contoh: 1.03"
                required
                value={form.sector_code}
                onChange={(e) =>
                  setForm((f) => ({ ...f, sector_code: e.target.value }))
                }
              />
              <p className="text-[11px] text-ink-muted">
                Jika kode sektor sudah terdaftar pada TA &amp; siklus ini,
                nilainya akan diperbarui otomatis.
              </p>
            </div>
          )}

          <Input
            label="Nama Sektor"
            required
            placeholder="Urusan Pemerintahan Bidang..."
            value={form.sector_name}
            onChange={(e) =>
              setForm((f) => ({ ...f, sector_name: e.target.value }))
            }
          />

          <div className="space-y-1">
            <Input
              label="Dana Disalurkan / Pagu (Rp)"
              type="number"
              step="0.01"
              min="0"
              required
              placeholder="0"
              value={form.allocated_amount}
              onChange={(e) =>
                setForm((f) => ({ ...f, allocated_amount: e.target.value }))
              }
            />
            {hasAllocInput && Number.isFinite(previewAlloc) && (
              <p className="text-[11px] font-mono text-ink-muted">
                Terbaca: {formatRupiahExact(previewAlloc)}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <Input
              label="Dana Dibelanjakan / Realisasi (Rp)"
              type="number"
              step="0.01"
              min="0"
              required
              placeholder="0"
              value={form.spent_amount}
              onChange={(e) =>
                setForm((f) => ({ ...f, spent_amount: e.target.value }))
              }
            />
            {hasSpentInput && Number.isFinite(previewSpent) && (
              <p className="text-[11px] font-mono text-ink-muted">
                Terbaca: {formatRupiahExact(previewSpent)}
              </p>
            )}
          </div>

          {/* Live Preview Rasio & Sisa Pagu */}
          {validPreviewNumbers && (
            <div
              className={`rounded-[4px] border p-3.5 space-y-2 ${
                isOverBudgetPreview
                  ? "bg-rose-50/70 border-anomaly-high/40"
                  : "bg-surface-subtle/70 border-hairline"
              }`}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="text-ink-secondary font-medium">
                  Estimasi Sisa Pagu
                </span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    isOverBudgetPreview
                      ? "text-anomaly-high"
                      : "text-ink-primary"
                  }`}
                >
                  {formatRupiahCompact(previewRemaining)}
                </span>
              </div>

              <div className="h-2 w-full rounded-full bg-slate-200/80 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    getAbsorptionStyle(previewRate).bar
                  }`}
                  style={{
                    width: `${Math.max(0, Math.min(100, previewRate))}%`,
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono">
                <span
                  className={
                    isOverBudgetPreview
                      ? "text-anomaly-high inline-flex items-center gap-1"
                      : "text-ink-muted"
                  }
                >
                  {isOverBudgetPreview ? (
                    <>
                      <AlertCircle className="w-3.5 h-3.5" />
                      Realisasi melebihi pagu
                    </>
                  ) : (
                    "Rasio serapan otomatis"
                  )}
                </span>
                <span
                  className={`font-bold ${
                    getAbsorptionStyle(previewRate).text
                  }`}
                >
                  {formatPercent(previewRate)}
                </span>
              </div>
            </div>
          )}

          {formError && (
            <p className="text-xs text-anomaly-high flex items-start gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{formError}</span>
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="subtle"
              onClick={closeModal}
              disabled={saveMutation.isPending}
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={saveMutation.isPending || isOverBudgetPreview}
            >
              {saveMutation.isPending ? "Menyimpan..." : "Simpan Pos Anggaran"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
