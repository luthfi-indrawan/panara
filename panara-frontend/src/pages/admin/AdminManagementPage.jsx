import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Users,
  UserCheck,
  UserX,
  ShieldCheck,
  Search,
  RefreshCw,
  RotateCcw,
  X,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Copy,
  Check,
  Building2,
  MapPin,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { userService } from "@/services/user.service";
import { extractApiError } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

const PASSWORD_POLICY =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{12,}$/;

const EMPTY_FORM = {
  region_code: "",
  email: "",
  password: "",
  full_name: "",
  nip: "",
  department_name: "",
};

const getPasswordChecks = (password = "") => [
  { id: "len", label: "Min. 12 karakter", met: password.length >= 12 },
  { id: "upper", label: "Huruf besar (A–Z)", met: /[A-Z]/.test(password) },
  { id: "lower", label: "Huruf kecil (a–z)", met: /[a-z]/.test(password) },
  { id: "digit", label: "Angka (0–9)", met: /\d/.test(password) },
  {
    id: "symbol",
    label: "Simbol (!@#$...)",
    met: /[^A-Za-z0-9]/.test(password),
  },
];

const getInitials = (name) => {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "AD";
  return parts
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
};

export default function AdminManagementPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState(""); // '' | 'ACTIVE' | 'INACTIVE'
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedEmailId, setCopiedEmailId] = useState(null);
  const [statusBanner, setStatusBanner] = useState(null); // { type: 'success' | 'error', text: string } | null

  // Modal Tambah Admin
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState("");

  // Modal Konfirmasi Ubah Status
  const [statusTarget, setStatusTarget] = useState(null); // { admin, nextActive } | null
  const [statusReason, setStatusReason] = useState("");
  const [statusError, setStatusError] = useState("");

  const adminsQuery = useQuery({
    queryKey: ["admin-users-list", page],
    queryFn: () => userService.listAdmins({ page, limit: 20 }),
  });

  const admins = adminsQuery.data?.data || [];
  const metadata = adminsQuery.data?.metadata;
  const totalItems = metadata?.total_items ?? admins.length;
  const isPaginated = totalItems > admins.length;

  const pageSummary = useMemo(() => {
    const activeCount = admins.filter((a) => Boolean(a.is_active)).length;
    const inactiveCount = admins.length - activeCount;
    const uniqueRegions = new Set(
      admins.map((a) => a.region?.region_code).filter(Boolean),
    ).size;
    return { activeCount, inactiveCount, uniqueRegions };
  }, [admins]);

  const processedAdmins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return admins.filter((a) => {
      if (statusFilter === "ACTIVE" && !a.is_active) return false;
      if (statusFilter === "INACTIVE" && a.is_active) return false;
      if (!q) return true;

      const haystack = [
        a.full_name,
        a.email,
        a.nip,
        a.department_name,
        a.region?.region_code,
        a.region?.name,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [admins, statusFilter, searchQuery]);

  const createMutation = useMutation({
    mutationFn: (payload) => userService.createAdmin(payload),
    onSuccess: (_res, vars) => {
      setCreateOpen(false);
      setForm(EMPTY_FORM);
      setShowPassword(false);
      setFormError("");
      setStatusBanner({
        type: "success",
        text: `Akun operator "${vars.full_name}" (${vars.email}) berhasil didaftarkan.`,
      });
      queryClient.invalidateQueries({ queryKey: ["admin-users-list"] });
      queryClient.invalidateQueries({ queryKey: ["admin-audit-logs"] });
    },
    onError: (err) => setFormError(extractApiError(err).display),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, isActive, reason }) =>
      userService.updateAdminStatus(id, {
        is_active: isActive,
        reason,
      }),
    onSuccess: (_res, vars) => {
      setStatusTarget(null);
      setStatusReason("");
      setStatusError("");
      setStatusBanner({
        type: "success",
        text: `Akun "${vars.name}" berhasil ${
          vars.isActive ? "diaktifkan kembali" : "dinonaktifkan"
        }.`,
      });
      queryClient.invalidateQueries({ queryKey: ["admin-users-list"] });
      queryClient.invalidateQueries({ queryKey: ["admin-audit-logs"] });
    },
    onError: (err) => setStatusError(extractApiError(err).display),
  });

  const openCreateModal = () => {
    setStatusBanner(null);
    setForm(EMPTY_FORM);
    setShowPassword(false);
    setFormError("");
    createMutation.reset();
    setCreateOpen(true);
  };

  const closeCreateModal = () => {
    if (createMutation.isPending) return;
    setCreateOpen(false);
    setShowPassword(false);
    setFormError("");
    createMutation.reset();
  };

  const openStatusModal = (admin) => {
    setStatusBanner(null);
    setStatusError("");
    setStatusReason("");
    statusMutation.reset();
    setStatusTarget({ admin, nextActive: !admin.is_active });
  };

  const closeStatusModal = () => {
    if (statusMutation.isPending) return;
    setStatusTarget(null);
    setStatusReason("");
    setStatusError("");
    statusMutation.reset();
  };

  const handleCreate = (e) => {
    e.preventDefault();
    setFormError("");

    const payload = {
      region_code: form.region_code.trim(),
      email: form.email.trim(),
      password: form.password,
      full_name: form.full_name.trim(),
      nip: form.nip.trim(),
      department_name: form.department_name.trim(),
    };

    if (!payload.region_code) {
      setFormError("Kode wilayah Kemendagri wajib diisi.");
      return;
    }
    if (!payload.full_name) {
      setFormError("Nama lengkap operator wajib diisi.");
      return;
    }
    if (!payload.email) {
      setFormError("Email dinas wajib diisi.");
      return;
    }
    if (!PASSWORD_POLICY.test(payload.password)) {
      setFormError(
        "Kata sandi wajib min. 12 karakter dengan kombinasi huruf besar, huruf kecil, angka, dan simbol.",
      );
      return;
    }

    createMutation.mutate(payload);
  };

  const handleConfirmStatus = (e) => {
    e.preventDefault();
    if (!statusTarget?.admin) return;
    setStatusError("");

    const { admin, nextActive } = statusTarget;
    const defaultReason = nextActive
      ? "Reaktivasi akun"
      : "Penonaktifan oleh administrator";

    statusMutation.mutate({
      id: admin.id,
      name: admin.full_name || admin.email,
      isActive: nextActive,
      reason: statusReason.trim() || defaultReason,
    });
  };

  const handleCopyEmail = async (id, email) => {
    try {
      await navigator.clipboard.writeText(String(email));
      setCopiedEmailId(id);
      setTimeout(() => {
        setCopiedEmailId((prev) => (prev === id ? null : prev));
      }, 1500);
    } catch {
      // Abaikan jika browser memblokir clipboard API
    }
  };

  const hasActiveFilters = Boolean(statusFilter || searchQuery.trim());
  const resetFilters = () => {
    setStatusFilter("");
    setSearchQuery("");
  };

  const passwordChecks = getPasswordChecks(form.password);
  const isPasswordValid = PASSWORD_POLICY.test(form.password);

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
        <div className="relative px-6 py-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[#F3D58D]">
                <ShieldCheck className="w-3 h-3" />
                {profile?.region?.region_code
                  ? `Hierarki ${profile.region.region_code}`
                  : "Kontrol Akses Operator"}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/75 font-mono tabular-nums">
                {totalItems} operator terdaftar
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Manajemen Operator Admin
            </h1>
            <p className="text-xs sm:text-sm text-white/80 max-w-2xl">
              Daftarkan, tinjau, atau nonaktifkan akun Admin di bawah hierarki
              wilayah{" "}
              {profile?.region?.name ? (
                <strong className="text-white">{profile.region.name}</strong>
              ) : (
                "Anda"
              )}
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              type="button"
              onClick={openCreateModal}
              className="bg-gold text-[#0F2544] hover:brightness-105 font-semibold border-0"
            >
              <Plus className="w-4 h-4" /> Tambah Admin
            </Button>
            <Button
              type="button"
              variant="subtle"
              size="sm"
              onClick={() => adminsQuery.refetch()}
              disabled={adminsQuery.isFetching}
              className="bg-white/10 border-white/25 text-white hover:bg-white/20"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  adminsQuery.isFetching ? "animate-spin" : ""
                }`}
              />
              Muat Ulang
            </Button>
          </div>
        </div>
      </header>

      {/* Global Status Banner */}
      {statusBanner && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-[4px] border text-xs font-medium ${
            statusBanner.type === "error"
              ? "bg-rose-50 border-anomaly-high/30 text-anomaly-high"
              : "bg-emerald-50 border-spent/30 text-spent"
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {statusBanner.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            {statusBanner.text}
          </span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            aria-label="Tutup pemberitahuan"
            className="opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Summary Strip */}
      {!adminsQuery.isLoading && !adminsQuery.isError && admins.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-pure-white border border-hairline border-l-4 border-l-navy rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-navy" /> Total Operator
            </p>
            <p className="text-xl font-bold text-navy font-mono tabular-nums mt-1">
              {totalItems}
            </p>
          </div>

          <div className="bg-pure-white border border-hairline border-l-4 border-l-spent rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-spent" /> Akun Aktif
              {isPaginated ? " (Hal. Ini)" : ""}
            </p>
            <p className="text-xl font-bold text-spent font-mono tabular-nums mt-1">
              {pageSummary.activeCount}
            </p>
          </div>

          <div className="bg-pure-white border border-hairline border-l-4 border-l-anomaly-high rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted flex items-center gap-1.5">
              <UserX className="w-3.5 h-3.5 text-anomaly-high" /> Nonaktif
              {isPaginated ? " (Hal. Ini)" : ""}
            </p>
            <p
              className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                pageSummary.inactiveCount > 0
                  ? "text-anomaly-high"
                  : "text-ink-primary"
              }`}
            >
              {pageSummary.inactiveCount}
            </p>
          </div>

          <div className="bg-pure-white border border-hairline border-l-4 border-l-gold rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-gold" /> Wilayah Cakupan
              {isPaginated ? " (Hal. Ini)" : ""}
            </p>
            <p className="text-xl font-bold text-ink-primary font-mono tabular-nums mt-1">
              {pageSummary.uniqueRegions}
            </p>
          </div>
        </div>
      )}

      {/* Filter & Search Toolbar (semua sejajar h-10) */}
      {!adminsQuery.isLoading && !adminsQuery.isError && admins.length > 0 && (
        <div className="bg-pure-white border border-hairline rounded-[6px] p-4 flex flex-wrap sm:flex-nowrap items-end gap-3">
          <div className="w-44 shrink-0">
            <label
              htmlFor="admin-status-filter"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
            >
              Status{isPaginated ? " (Hal. Ini)" : ""}
            </label>
            <select
              id="admin-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm text-ink-primary focus:outline-none focus:border-navy"
            >
              <option value="">Semua Status</option>
              <option value="ACTIVE">AKTIF</option>
              <option value="INACTIVE">NONAKTIF</option>
            </select>
          </div>

          <div className="flex-1 min-w-[200px]">
            <label
              htmlFor="admin-search"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
            >
              Cari Operator{isPaginated ? " (Hal. Ini)" : ""}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="admin-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Nama, email, NIP, OPD, atau kode/nama wilayah..."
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

          {hasActiveFilters && (
            <Button
              type="button"
              variant="subtle"
              onClick={resetFilters}
              className="h-10 shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </Button>
          )}
        </div>
      )}

      {/* States & Table */}
      {adminsQuery.isLoading && <EditorialSkeleton rows={5} />}
      {adminsQuery.isError && (
        <ErrorState error={adminsQuery.error} onRetry={adminsQuery.refetch} />
      )}
      {!adminsQuery.isLoading &&
        !adminsQuery.isError &&
        admins.length === 0 && (
          <EmptyState
            title="Belum ada operator Admin"
            description="Tambahkan akun operator instansi di bawah hierarki wilayah Anda."
            action={
              <Button type="button" onClick={openCreateModal}>
                <Plus className="w-4 h-4" /> Tambah Admin Pertama
              </Button>
            }
          />
        )}

      {!adminsQuery.isLoading && !adminsQuery.isError && admins.length > 0 && (
        <div className="bg-pure-white border border-hairline rounded-[6px] overflow-hidden shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
          <div className="px-4 py-2.5 border-b border-hairline bg-surface-subtle/40 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span>
              Menampilkan{" "}
              <strong className="font-mono text-ink-primary">
                {processedAdmins.length}
              </strong>{" "}
              dari{" "}
              <strong className="font-mono text-ink-primary">
                {totalItems}
              </strong>{" "}
              operator
              {hasActiveFilters && isPaginated
                ? " (filter pada halaman aktif)"
                : ""}
            </span>
            {statusFilter && (
              <span className="px-2 py-0.5 rounded-full bg-navy/5 border border-navy/10 font-mono text-[11px] text-navy">
                status: {statusFilter === "ACTIVE" ? "AKTIF" : "NONAKTIF"}
              </span>
            )}
          </div>

          {processedAdmins.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <p className="text-sm font-semibold text-ink-primary">
                Tidak ada operator yang cocok dengan filter aktif
              </p>
              <p className="text-xs text-ink-muted mt-1">
                {isPaginated
                  ? "Coba ubah filter atau periksa halaman berikutnya."
                  : "Coba ubah kata kunci pencarian atau status."}
              </p>
              <Button
                type="button"
                variant="subtle"
                size="sm"
                onClick={resetFilters}
                className="mt-3"
              >
                Reset Filter
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-ink-primary/80 text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/60">
                    <th className="py-3 px-4">Operator &amp; Email</th>
                    <th className="py-3 px-4">OPD / Instansi</th>
                    <th className="py-3 px-4">Wilayah</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {processedAdmins.map((a) => {
                    const isSelf = a.id === profile?.id;
                    return (
                      <tr
                        key={a.id}
                        className={`hover:bg-surface-subtle/60 transition-colors ${
                          isSelf ? "bg-gold-soft/15" : ""
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="flex items-start gap-3 min-w-0">
                            <span
                              className={`mt-0.5 w-8 h-8 rounded-full border shrink-0 flex items-center justify-center text-[11px] font-bold ${
                                isSelf
                                  ? "bg-navy text-[#F3D58D] border-navy"
                                  : a.is_active
                                    ? "bg-navy/10 text-navy border-navy/15"
                                    : "bg-surface-subtle text-ink-muted border-border-strong"
                              }`}
                            >
                              {getInitials(a.full_name)}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-semibold text-ink-primary truncate">
                                  {a.full_name}
                                </p>
                                {isSelf && (
                                  <span className="px-1.5 py-0.5 rounded-[3px] bg-gold-soft border border-gold/30 text-[10px] font-semibold uppercase tracking-[0.04em] text-[#8C6418]">
                                    Anda
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-xs text-ink-muted truncate">
                                  {a.email}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyEmail(a.id, a.email)}
                                  title="Salin email"
                                  aria-label={`Salin email ${a.email}`}
                                  className="text-ink-muted hover:text-navy cursor-pointer shrink-0"
                                >
                                  {copiedEmailId === a.id ? (
                                    <Check className="w-3 h-3 text-spent" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                              {a.nip && (
                                <p className="text-[10.5px] font-mono text-ink-muted mt-0.5">
                                  NIP: {a.nip}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-xs text-ink-secondary">
                          {a.department_name ? (
                            <span className="inline-flex items-start gap-1.5">
                              <Building2 className="w-3.5 h-3.5 text-ink-muted mt-0.5 shrink-0" />
                              <span>{a.department_name}</span>
                            </span>
                          ) : (
                            <span className="text-ink-muted">—</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          {a.region?.region_code || a.region?.name ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex px-2 py-0.5 rounded-[3px] bg-navy/5 border border-navy/10 font-mono text-xs font-semibold text-navy">
                                {a.region?.region_code || "—"}
                              </span>
                              {a.region?.name && (
                                <p className="text-xs text-ink-secondary">
                                  {a.region.name}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-ink-muted">—</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <Badge
                            variant={a.is_active ? "normal" : "danger"}
                            className="font-mono text-[11px]"
                          >
                            {a.is_active ? "AKTIF" : "NONAKTIF"}
                          </Badge>
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          {isSelf ? (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-[3px] bg-surface-subtle border border-hairline text-[11px] font-medium text-ink-muted">
                              Akun Anda
                            </span>
                          ) : (
                            <Button
                              type="button"
                              variant={a.is_active ? "danger" : "subtle"}
                              size="sm"
                              disabled={statusMutation.isPending}
                              onClick={() => openStatusModal(a)}
                            >
                              {a.is_active ? (
                                <>
                                  <UserMinus className="w-3.5 h-3.5" />
                                  Nonaktifkan
                                </>
                              ) : (
                                <>
                                  <UserPlus className="w-3.5 h-3.5" />
                                  Aktifkan
                                </>
                              )}
                            </Button>
                          )}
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

      {!adminsQuery.isLoading && !adminsQuery.isError && admins.length > 0 && (
        <Pagination metadata={metadata} onPageChange={setPage} />
      )}

      {/* Modal Tambah Admin */}
      <Modal
        open={createOpen}
        onClose={closeCreateModal}
        title="Daftarkan Admin Instansi Baru"
        subtitle="Akun baru akan terikat pada kode wilayah Kemendagri yang ditentukan dan tercatat di Log Audit."
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Kode Wilayah Kemendagri"
              required
              placeholder="Contoh: 32.75"
              value={form.region_code}
              onChange={(e) => {
                setForm((f) => ({ ...f, region_code: e.target.value }));
                if (formError) setFormError("");
              }}
              className="font-mono"
            />
            <Input
              label="NIP (opsional)"
              placeholder="18 digit NIP"
              value={form.nip}
              onChange={(e) => {
                setForm((f) => ({ ...f, nip: e.target.value }));
                if (formError) setFormError("");
              }}
              className="font-mono"
            />
          </div>

          <Input
            label="Nama Lengkap"
            required
            placeholder="Nama lengkap pejabat / operator"
            value={form.full_name}
            onChange={(e) => {
              setForm((f) => ({ ...f, full_name: e.target.value }));
              if (formError) setFormError("");
            }}
          />

          <Input
            label="Email Dinas"
            type="email"
            required
            placeholder="operator@instansi.go.id"
            value={form.email}
            onChange={(e) => {
              setForm((f) => ({ ...f, email: e.target.value }));
              if (formError) setFormError("");
            }}
          />

          <Input
            label="Nama OPD / Instansi (opsional)"
            placeholder="Contoh: Dinas Pekerjaan Umum"
            value={form.department_name}
            onChange={(e) => {
              setForm((f) => ({ ...f, department_name: e.target.value }));
              if (formError) setFormError("");
            }}
          />

          <div className="space-y-2">
            <label
              htmlFor="admin-create-password"
              className="block text-xs font-semibold uppercase tracking-[0.04em] text-ink-secondary"
            >
              Kata Sandi <span className="text-anomaly-high">*</span>
            </label>
            <div className="relative">
              <input
                id="admin-create-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => {
                  setForm((f) => ({ ...f, password: e.target.value }));
                  if (formError) setFormError("");
                }}
                placeholder="Minimal 12 karakter kombinasi kuat"
                className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] pl-3 pr-10 text-sm font-mono text-ink-primary placeholder:font-sans placeholder:text-ink-muted focus:outline-none focus:border-navy"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={
                  showPassword
                    ? "Sembunyikan kata sandi"
                    : "Tampilkan kata sandi"
                }
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-navy cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              {passwordChecks.map((rule) => (
                <span
                  key={rule.id}
                  className={`inline-flex items-center gap-1.5 text-[11px] ${
                    rule.met ? "text-spent font-medium" : "text-ink-muted"
                  }`}
                >
                  <CheckCircle2
                    className={`w-3 h-3 shrink-0 ${
                      rule.met ? "text-spent" : "text-slate-300"
                    }`}
                  />
                  {rule.label}
                </span>
              ))}
            </div>
          </div>

          {formError && (
            <p className="text-xs text-anomaly-high flex items-start gap-1.5 bg-rose-50 border border-anomaly-high/25 px-3 py-2 rounded-[3px]">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{formError}</span>
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="subtle"
              disabled={createMutation.isPending}
              onClick={closeCreateModal}
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={createMutation.isPending || !isPasswordValid}
            >
              {createMutation.isPending ? "Mendaftarkan..." : "Daftarkan Admin"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Konfirmasi Ubah Status */}
      <Modal
        open={Boolean(statusTarget)}
        onClose={closeStatusModal}
        title={
          statusTarget?.nextActive
            ? "Konfirmasi Aktivasi Akun"
            : "Konfirmasi Penonaktifan Akun"
        }
        subtitle="Perubahan status akses operator akan tercatat permanen di Log Audit Immutable."
      >
        {statusTarget?.admin && (
          <form onSubmit={handleConfirmStatus} className="space-y-4">
            <div
              className={`p-3.5 rounded-[4px] border space-y-1.5 ${
                statusTarget.nextActive
                  ? "bg-emerald-50/70 border-spent/30"
                  : "bg-rose-50/70 border-anomaly-high/30"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink-primary truncate">
                    {statusTarget.admin.full_name}
                  </p>
                  <p className="text-xs text-ink-secondary truncate">
                    {statusTarget.admin.email}
                  </p>
                </div>
                <Badge
                  variant={statusTarget.nextActive ? "normal" : "danger"}
                  className="font-mono text-[10.5px] shrink-0"
                >
                  {statusTarget.nextActive ? "→ AKTIF" : "→ NONAKTIF"}
                </Badge>
              </div>
              {statusTarget.admin.region?.region_code && (
                <p className="text-[11px] font-mono text-ink-muted pt-1 border-t border-black/5">
                  Wilayah: {statusTarget.admin.region.region_code} —{" "}
                  {statusTarget.admin.region.name || "—"}
                </p>
              )}
            </div>

            <Textarea
              label="Alasan Perubahan Status (opsional)"
              placeholder={
                statusTarget.nextActive
                  ? "Default: Reaktivasi akun"
                  : "Default: Penonaktifan oleh administrator"
              }
              value={statusReason}
              onChange={(e) => {
                setStatusReason(e.target.value);
                if (statusError) setStatusError("");
              }}
              rows={3}
            />

            {statusError && (
              <p className="text-xs text-anomaly-high flex items-start gap-1.5 bg-rose-50 border border-anomaly-high/25 px-3 py-2 rounded-[3px]">
                <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>{statusError}</span>
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="subtle"
                disabled={statusMutation.isPending}
                onClick={closeStatusModal}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant={statusTarget.nextActive ? undefined : "danger"}
                disabled={statusMutation.isPending}
              >
                {statusMutation.isPending
                  ? "Memproses..."
                  : statusTarget.nextActive
                    ? "Ya, Aktifkan Akun"
                    : "Ya, Nonaktifkan Akun"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
