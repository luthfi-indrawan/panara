import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil } from "lucide-react";
import { useRegionScope } from "@/hooks/useRegionScope";
import { budgetService } from "@/services/budget.service";
import { FISCAL_YEARS, BUDGET_CYCLES } from "@/lib/constants";
import { formatRupiahCompact, formatPercent } from "@/lib/format";
import { extractApiError } from "@/lib/utils";
import { Input, Select } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

export default function AdminBudgetsPage() {
  const { regionCode } = useRegionScope();
  const queryClient = useQueryClient();

  const [fiscalYear, setFiscalYear] = useState(2026);
  const [budgetCycle, setBudgetCycle] = useState("MURNI");
  const [page, setPage] = useState(1);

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

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editing) {
        return budgetService.updateSectorBudget(editing.id, {
          sector_name: form.sector_name,
          allocated_amount: form.allocated_amount,
          spent_amount: form.spent_amount,
        });
      }
      return budgetService.upsertSectorBudget({
        fiscal_year: fiscalYear,
        budget_cycle: budgetCycle,
        sector_code: form.sector_code,
        sector_name: form.sector_name,
        allocated_amount: form.allocated_amount,
        spent_amount: form.spent_amount,
      });
    },
    onSuccess: () => {
      setModalOpen(false);
      setEditing(null);
      setFormError("");
      queryClient.invalidateQueries({ queryKey: ["admin-budgets"] });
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
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({
      sector_code: row.sector_code,
      sector_name: row.sector_name,
      allocated_amount: String(row.allocated_amount),
      spent_amount: String(row.spent_amount),
    });
    setFormError("");
    setModalOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const alloc = Number(form.allocated_amount);
    const spent = Number(form.spent_amount);
    if (
      !Number.isFinite(alloc) ||
      alloc < 0 ||
      !Number.isFinite(spent) ||
      spent < 0
    ) {
      setFormError("Nominal harus berupa angka positif.");
      return;
    }
    if (spent > alloc) {
      setFormError(
        "Dana dibelanjakan (spent_amount) tidak boleh melebihi dana disalurkan (allocated_amount).",
      );
      return;
    }
    saveMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="text-2xl font-bold text-ink-primary">
            Manajemen Anggaran Sektor
          </h1>
          <p className="text-sm text-ink-secondary mt-0.5">
            Yurisdiksi terikat:{" "}
            <span className="font-mono font-semibold text-navy">
              {regionCode}
            </span>
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="w-4 h-4" /> Tambah / Upsert Sektor
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <Select
          label="Tahun Anggaran"
          value={fiscalYear}
          onChange={(e) => {
            setFiscalYear(Number(e.target.value));
            setPage(1);
          }}
          className="w-36"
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
          onChange={(e) => {
            setBudgetCycle(e.target.value);
            setPage(1);
          }}
          className="w-48"
        >
          {BUDGET_CYCLES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </Select>
      </div>

      {listQuery.isLoading && <EditorialSkeleton rows={5} />}
      {listQuery.isError && (
        <ErrorState error={listQuery.error} onRetry={listQuery.refetch} />
      )}
      {listQuery.data?.data?.length === 0 && (
        <EmptyState
          title="Belum ada data sektor anggaran"
          description="Klik Tambah / Upsert Sektor untuk memulai."
        />
      )}
      {listQuery.data?.data?.length > 0 && (
        <div className="overflow-x-auto bg-pure-white border border-hairline rounded-[4px]">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-ink-primary text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/50">
                <th className="py-3 px-4">Kode</th>
                <th className="py-3 px-4">Nama Sektor</th>
                <th className="py-3 px-4 text-right">Disalurkan</th>
                <th className="py-3 px-4 text-right">Dibelanjakan</th>
                <th className="py-3 px-4 text-right">Serapan</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline tabular-nums">
              {listQuery.data.data.map((row) => (
                <tr key={row.id} className="hover:bg-surface-subtle/40">
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-navy">
                    {row.sector_code}
                  </td>
                  <td className="py-3 px-4 font-medium">{row.sector_name}</td>
                  <td className="py-3 px-4 text-right font-mono">
                    {formatRupiahCompact(row.allocated_amount)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-spent">
                    {formatRupiahCompact(row.spent_amount)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono">
                    {formatPercent(row.absorption_rate)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openEdit(row)}
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit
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
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? `Edit Sektor ${editing.sector_code}`
            : "Tambah / Upsert Pos Anggaran"
        }
        subtitle={`TA ${fiscalYear} · ${budgetCycle} · Wilayah ${regionCode}`}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {!editing && (
            <Input
              label="Kode Sektor"
              placeholder="Contoh: 1.03"
              required
              value={form.sector_code}
              onChange={(e) =>
                setForm((f) => ({ ...f, sector_code: e.target.value }))
              }
            />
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
          <Input
            label="Dana Disalurkan / Pagu (allocated_amount)"
            type="number"
            step="0.01"
            min="0"
            required
            value={form.allocated_amount}
            onChange={(e) =>
              setForm((f) => ({ ...f, allocated_amount: e.target.value }))
            }
          />
          <Input
            label="Dana Dibelanjakan / Realisasi (spent_amount)"
            type="number"
            step="0.01"
            min="0"
            required
            value={form.spent_amount}
            onChange={(e) =>
              setForm((f) => ({ ...f, spent_amount: e.target.value }))
            }
          />
          {formError && (
            <p className="text-xs text-anomaly-high">{formError}</p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="subtle" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? "Menyimpan..." : "Simpan Pos Anggaran"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
