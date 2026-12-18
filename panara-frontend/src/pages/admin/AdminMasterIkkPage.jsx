import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Pencil,
  Search,
  RefreshCw,
  RotateCcw,
  X,
  AlertCircle,
  CheckCircle2,
  ArrowUpDown,
  ArrowRight,
  Globe2,
  Scale,
  TrendingUp,
  MapPin,
  Loader2,
} from "lucide-react";
import { regionService } from "@/services/region.service";
import { formatDecimal, formatRupiah } from "@/lib/format";
import { extractApiError } from "@/lib/utils";
import { Input, Textarea } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

// Rentang valid ketat: 0.0001 s.d. 10.0000 (maks. 4 angka di belakang koma)
const IKK_REGEX = /^(?:0\.\d{1,4}|[1-9](?:\.\d{1,4})?|10(?:\.0{1,4})?)$/;

const LEVEL_META = {
  1: { label: "Pusat", variant: "navy" },
  2: { label: "Provinsi", variant: "warn" },
  3: { label: "Kab / Kota", variant: "neutral" },
};

const getIkkDeltaTone = (ikk) => {
  const diff = ikk - 1;
  if (Math.abs(diff) < 0.00005) {
    return { bar: "bg-slate-400", text: "text-ink-muted", badge: "Basis" };
  }
  if (diff < 0) {
    return {
      bar: "bg-spent",
      text: "text-spent",
      badge: `${(diff * 100).toFixed(2)}%`,
    };
  }
  if (diff >= 0.35) {
    return {
      bar: "bg-anomaly-high",
      text: "text-anomaly-high",
      badge: `+${(diff * 100).toFixed(2)}%`,
    };
  }
  if (diff >= 0.15) {
    return {
      bar: "bg-amber-600",
      text: "text-amber-700",
      badge: `+${(diff * 100).toFixed(2)}%`,
    };
  }
  return {
    bar: "bg-gold",
    text: "text-[#8C6418]",
    badge: `+${(diff * 100).toFixed(2)}%`,
  };
};

const toEditableIkk = (val) => {
  const num = Number(val);
  if (val != null && val !== "" && Number.isFinite(num)) {
    return num.toFixed(4);
  }
  return "";
};

const isValidIkkString = (raw) => {
  const trimmed = String(raw || "").trim();
  if (!IKK_REGEX.test(trimmed)) return false;
  const num = Number(trimmed);
  return Number.isFinite(num) && num > 0 && num <= 10;
};

export default function AdminMasterIkkPage() {
  const queryClient = useQueryClient();

  const [searchInput, setSearchInput] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [levelFilter, setLevelFilter] = useState(""); // '' | '1' | '2' | '3'
  const [sortOption, setSortOption] = useState("region_code:asc");
  const [page, setPage] = useState(1);

  const [statusBanner, setStatusBanner] = useState(null); // { type: 'success' | 'error', text: string } | null

  // State modal ubah IKK
  const [editing, setEditing] = useState(null);
  const [ikkValue, setIkkValue] = useState("");
  const [bpsNote, setBpsNote] = useState("");
  const [errMsg, setErrMsg] = useState("");

  // Debounce pencarian agar tidak menembak API setiap ketikan
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedQ((prev) => {
        if (prev !== trimmed) {
          setPage(1);
        }
        return trimmed;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const listQuery = useQuery({
    queryKey: ["master-ikk-regions", debouncedQ, page],
    queryFn: () =>
      regionService.listRegions({
        ...(debouncedQ ? { q: debouncedQ } : {}),
        page,
        limit: 25,
      }),
  });

  const regions = listQuery.data?.data || [];
  const metadata = listQuery.data?.metadata;
  const totalItems = metadata?.total_items ?? regions.length;
  const isPaginated = totalItems > regions.length;

  const pageStats = useMemo(() => {
    const numeric = regions
      .map((r) => Number(r.ikk_index))
      .filter((n) => Number.isFinite(n) && n > 0);

    if (!numeric.length) {
      return { avg: 0, min: 0, max: 0, aboveBaseline: 0, maxSpread: 0.25 };
    }

    const avg = numeric.reduce((sum, n) => sum + n, 0) / numeric.length;
    const min = Math.min(...numeric);
    const max = Math.max(...numeric);
    const aboveBaseline = numeric.filter((n) => n > 1).length;
    const maxSpread = Math.max(0.25, ...numeric.map((n) => Math.abs(n - 1)));

    return { avg, min, max, aboveBaseline, maxSpread };
  }, [regions]);

  const processedRegions = useMemo(() => {
    const filtered = levelFilter
      ? regions.filter((r) => String(r.level) === levelFilter)
      : regions;

    const [field, dir] = sortOption.split(":");
    const mult = dir === "desc" ? -1 : 1;

    return [...filtered].sort((a, b) => {
      if (field === "region_code") {
        return (
          String(a.region_code || "").localeCompare(
            String(b.region_code || ""),
            "id",
            { numeric: true },
          ) * mult
        );
      }
      if (field === "name") {
        return (
          String(a.name || "").localeCompare(String(b.name || ""), "id") * mult
        );
      }
      if (field === "ikk_index") {
        return ((Number(a.ikk_index) || 0) - (Number(b.ikk_index) || 0)) * mult;
      }
      return 0;
    });
  }, [regions, levelFilter, sortOption]);

  const updateMutation = useMutation({
    mutationFn: ({ regionCode, ikkIndex, note }) =>
      regionService.updateRegionIkk(regionCode, {
        ikk_index: ikkIndex,
        bps_reference_note: note || undefined,
      }),
    onSuccess: (_res, vars) => {
      setEditing(null);
      setIkkValue("");
      setBpsNote("");
      setErrMsg("");
      setStatusBanner({
        type: "success",
        text: `IKK wilayah ${vars.name} (${vars.regionCode}) berhasil diperbarui menjadi ${formatDecimal(vars.ikkIndex, 4)}.`,
      });
      queryClient.invalidateQueries({ queryKey: ["master-ikk-regions"] });
      queryClient.invalidateQueries({ queryKey: ["admin-audit-logs"] });
    },
    onError: (err) => setErrMsg(extractApiError(err).display),
  });

  const openEditModal = (region) => {
    setStatusBanner(null);
    setErrMsg("");
    setBpsNote("");
    updateMutation.reset();
    setIkkValue(toEditableIkk(region.ikk_index));
    setEditing(region);
  };

  const closeEditModal = () => {
    if (updateMutation.isPending) return;
    setEditing(null);
    setErrMsg("");
    updateMutation.reset();
  };

  const handleSave = (e) => {
    e.preventDefault();
    setErrMsg("");

    const trimmed = ikkValue.trim();
    if (trimmed.includes(",")) {
      setErrMsg(
        "Gunakan tanda titik (.) sebagai pemisah desimal, bukan koma (contoh: 1.0450).",
      );
      return;
    }
    if (!isValidIkkString(trimmed)) {
      setErrMsg(
        "Nilai IKK harus desimal positif (0.0001 s.d. 10.0000 dan maks. 4 angka di belakang koma).",
      );
      return;
    }

    updateMutation.mutate({
      regionCode: editing.region_code,
      name: editing.name,
      ikkIndex: trimmed,
      note: bpsNote.trim(),
    });
  };

  const handleClearSearch = () => {
    setSearchInput("");
    setDebouncedQ("");
    setPage(1);
  };

  const resetFilters = () => {
    setSearchInput("");
    setDebouncedQ("");
    setLevelFilter("");
    setSortOption("region_code:asc");
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    searchInput.trim() || levelFilter || sortOption !== "region_code:asc",
  );

  // Kalkulasi live preview di modal
  const oldIkkNum = Number(editing?.ikk_index) || 0;
  const trimmedIkkInput = ikkValue.trim();
  const isInputValid = isValidIkkString(trimmedIkkInput);
  const newIkkNum = isInputValid ? Number(trimmedIkkInput) : null;
  const ikkDelta = newIkkNum != null ? newIkkNum - oldIkkNum : 0;
  const ikkDeltaPct =
    newIkkNum != null && oldIkkNum > 0 ? (ikkDelta / oldIkkNum) * 100 : 0;
  const previewTone =
    newIkkNum != null ? getIkkDeltaTone(newIkkNum) : getIkkDeltaTone(1);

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
                <Globe2 className="w-3 h-3" />
                Khusus Pusat · Kode 00
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/75 font-mono tabular-nums">
                {totalItems} wilayah terdaftar
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Master IKK Wilayah (BPS)
            </h1>
            <p className="text-xs sm:text-sm text-white/80 max-w-2xl">
              Perbarui Indeks Kemahalan Konstruksi / Wilayah sebagai faktor
              penyesuaian referensi harga lintas daerah (basis nasional{" "}
              <span className="font-mono font-semibold text-white">1.0000</span>
              ).
            </p>
          </div>

          <Button
            type="button"
            variant="subtle"
            size="sm"
            onClick={() => listQuery.refetch()}
            disabled={listQuery.isFetching}
            className="bg-white/10 border-white/25 text-white hover:bg-white/20 shrink-0 self-start sm:self-end"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                listQuery.isFetching ? "animate-spin" : ""
              }`}
            />
            Muat Ulang
          </Button>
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
      {!listQuery.isLoading && !listQuery.isError && regions.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-pure-white border border-hairline border-l-4 border-l-navy rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-navy" /> Total Wilayah
            </p>
            <p className="text-xl font-bold text-navy font-mono tabular-nums mt-1">
              {totalItems}
            </p>
          </div>

          <div className="bg-pure-white border border-hairline border-l-4 border-l-gold rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted flex items-center gap-1.5">
              <Scale className="w-3.5 h-3.5 text-gold" /> Rata-rata IKK
              {isPaginated ? " (Hal.)" : ""}
            </p>
            <p className="text-xl font-bold text-ink-primary font-mono tabular-nums mt-1">
              {formatDecimal(pageStats.avg, 4)}
            </p>
          </div>

          <div className="bg-pure-white border border-hairline border-l-4 border-l-slate-300 rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
              Rentang IKK{isPaginated ? " (Hal. Ini)" : ""}
            </p>
            <p className="text-base sm:text-lg font-bold text-ink-primary font-mono tabular-nums mt-1.5">
              {formatDecimal(pageStats.min, 2)} –{" "}
              {formatDecimal(pageStats.max, 2)}
            </p>
          </div>

          <div className="bg-pure-white border border-hairline border-l-4 border-l-anomaly-high rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-anomaly-high" /> Di Atas
              Basis 1.0{isPaginated ? " (Hal.)" : ""}
            </p>
            <p className="text-xl font-bold text-anomaly-high font-mono tabular-nums mt-1">
              {pageStats.aboveBaseline}{" "}
              <span className="text-xs font-normal text-ink-muted">
                / {regions.length}
              </span>
            </p>
          </div>
        </div>
      )}

      {/* Search, Filter & Sort Toolbar (semua sejajar h-10) */}
      <div className="bg-pure-white border border-hairline rounded-[6px] p-4 flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="flex-1 min-w-0 lg:max-w-md">
          <label
            htmlFor="ikk-search"
            className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
          >
            Cari Wilayah (Server)
          </label>
          <div className="relative">
            {listQuery.isFetching && debouncedQ ? (
              <Loader2 className="w-4 h-4 text-navy animate-spin absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            ) : (
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            )}
            <input
              id="ikk-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Nama daerah atau kode Kemendagri..."
              className="w-full h-10 pl-9 pr-8 bg-pure-white border border-border-strong rounded-[3px] text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-navy"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-end gap-2.5">
          <div className="w-40 shrink-0">
            <label
              htmlFor="ikk-level-filter"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
            >
              Level{isPaginated ? " (Hal. Ini)" : ""}
            </label>
            <select
              id="ikk-level-filter"
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm text-ink-primary focus:outline-none focus:border-navy"
            >
              <option value="">Semua Level</option>
              <option value="1">Level 1 (Pusat)</option>
              <option value="2">Level 2 (Provinsi)</option>
              <option value="3">Level 3 (Kab/Kota)</option>
            </select>
          </div>

          <div className="w-48 shrink-0">
            <label
              htmlFor="ikk-sort"
              className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
            >
              <ArrowUpDown className="w-3 h-3" /> Urutkan
              {isPaginated ? " (Hal. Ini)" : ""}
            </label>
            <select
              id="ikk-sort"
              value={sortOption}
              onChange={(e) => setSortOption(e.target.value)}
              className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm text-ink-primary focus:outline-none focus:border-navy"
            >
              <option value="region_code:asc">Kode Wilayah (A–Z)</option>
              <option value="ikk_index:desc">IKK Tertinggi</option>
              <option value="ikk_index:asc">IKK Terendah</option>
              <option value="name:asc">Nama Daerah (A–Z)</option>
            </select>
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
      </div>

      {/* States & Table */}
      {listQuery.isLoading && <EditorialSkeleton rows={6} />}
      {listQuery.isError && (
        <ErrorState error={listQuery.error} onRetry={listQuery.refetch} />
      )}
      {!listQuery.isLoading && !listQuery.isError && regions.length === 0 && (
        <EmptyState
          title="Wilayah tidak ditemukan"
          description={
            debouncedQ
              ? `Tidak ada daerah yang cocok dengan "${debouncedQ}".`
              : "Belum ada data wilayah terdaftar."
          }
          action={
            debouncedQ && (
              <Button
                type="button"
                variant="subtle"
                onClick={handleClearSearch}
              >
                <RotateCcw className="w-3.5 h-3.5" /> Hapus Pencarian
              </Button>
            )
          }
        />
      )}

      {!listQuery.isLoading && !listQuery.isError && regions.length > 0 && (
        <div className="bg-pure-white border border-hairline rounded-[6px] overflow-hidden shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
          <div className="px-4 py-2.5 border-b border-hairline bg-surface-subtle/40 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span>
              Menampilkan{" "}
              <strong className="font-mono text-ink-primary">
                {processedRegions.length}
              </strong>{" "}
              dari{" "}
              <strong className="font-mono text-ink-primary">
                {totalItems}
              </strong>{" "}
              wilayah
              {levelFilter && isPaginated
                ? " (filter level pada halaman aktif)"
                : ""}
            </span>
            <span className="inline-flex items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-spent" /> &lt; 1.0000
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-gold" /> +1–15%
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-anomaly-high" /> ≥ +35%
              </span>
            </span>
          </div>

          {processedRegions.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <p className="text-sm font-semibold text-ink-primary">
                Tidak ada wilayah Level {levelFilter} di halaman ini
              </p>
              <p className="text-xs text-ink-muted mt-1">
                Reset filter level atau periksa halaman tabel berikutnya.
              </p>
              <Button
                type="button"
                variant="subtle"
                size="sm"
                onClick={() => setLevelFilter("")}
                className="mt-3"
              >
                Tampilkan Semua Level
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-sm text-left border-collapse">
                <thead>
                  <tr className="border-b border-ink-primary/80 text-[11px] uppercase tracking-[0.06em] text-ink-muted bg-surface-subtle/60">
                    <th className="py-3 px-4">Kode</th>
                    <th className="py-3 px-4">Nama Wilayah</th>
                    <th className="py-3 px-4">Level</th>
                    <th className="py-3 px-4 w-56">Posisi thd Basis 1.0000</th>
                    <th className="py-3 px-4 text-right">IKK Index</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline tabular-nums">
                  {processedRegions.map((r) => {
                    const ikkNum = Number(r.ikk_index) || 1;
                    const diff = ikkNum - 1;
                    const tone = getIkkDeltaTone(ikkNum);
                    const spreadPct = Math.min(
                      50,
                      Math.max(
                        Math.abs(diff) < 0.00005 ? 0 : 4,
                        (Math.abs(diff) / pageStats.maxSpread) * 50,
                      ),
                    );
                    const levelInfo = LEVEL_META[r.level] || {
                      label: `Level ${r.level}`,
                      variant: "neutral",
                    };

                    return (
                      <tr
                        key={r.region_code}
                        className="group hover:bg-surface-subtle/60 transition-colors"
                      >
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex px-2 py-0.5 rounded-[3px] bg-navy/5 border border-navy/10 font-mono text-xs font-semibold text-navy">
                            {r.region_code}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-ink-primary">
                          {r.name}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <Badge
                            variant={levelInfo.variant}
                            className="text-[10.5px]"
                          >
                            {levelInfo.label}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="relative flex-1 h-2 rounded-full bg-slate-200/80 overflow-hidden">
                              {/* Garis tengah basis 1.0000 */}
                              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-ink-primary/40 -translate-x-1/2 z-10" />
                              {Math.abs(diff) < 0.00005 ? (
                                <span className="absolute left-1/2 top-1/2 w-2 h-2 rounded-full bg-navy -translate-x-1/2 -translate-y-1/2" />
                              ) : diff < 0 ? (
                                <div
                                  className={`absolute top-0 bottom-0 rounded-l-full ${tone.bar}`}
                                  style={{
                                    right: "50%",
                                    width: `${spreadPct}%`,
                                  }}
                                />
                              ) : (
                                <div
                                  className={`absolute top-0 bottom-0 rounded-r-full ${tone.bar}`}
                                  style={{
                                    left: "50%",
                                    width: `${spreadPct}%`,
                                  }}
                                />
                              )}
                            </div>
                            <span
                              className={`w-14 text-right font-mono text-[11px] font-semibold shrink-0 ${tone.text}`}
                            >
                              {tone.badge}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-ink-primary whitespace-nowrap">
                          {formatDecimal(r.ikk_index, 4)}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditModal(r)}
                            className="text-navy hover:bg-navy/5"
                          >
                            <Pencil className="w-3.5 h-3.5" /> Ubah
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

      {!listQuery.isLoading && !listQuery.isError && regions.length > 0 && (
        <Pagination metadata={metadata} onPageChange={setPage} />
      )}

      {/* Modal Perbarui IKK */}
      <Modal
        open={Boolean(editing)}
        onClose={closeEditModal}
        title={`Perbarui IKK: ${editing?.name || ""}`}
        subtitle={`Kode wilayah: ${editing?.region_code || ""} · ${
          LEVEL_META[editing?.level]?.label || `Level ${editing?.level ?? ""}`
        }`}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {/* Info Nilai Saat Ini */}
          {editing && (
            <div className="p-3.5 rounded-[4px] bg-surface-subtle/75 border border-hairline flex items-center justify-between gap-3">
              <div>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                  IKK Saat Ini
                </p>
                <p className="text-lg font-bold font-mono tabular-nums text-navy">
                  {formatDecimal(editing.ikk_index, 4)}
                </p>
              </div>
              <Button
                type="button"
                variant="subtle"
                size="sm"
                disabled={updateMutation.isPending}
                onClick={() => {
                  setIkkValue("1.0000");
                  if (errMsg) setErrMsg("");
                }}
              >
                Set ke Basis 1.0000
              </Button>
            </div>
          )}

          <div className="space-y-1">
            <Input
              label="Nilai IKK Baru (contoh: 1.0450)"
              type="text"
              inputMode="decimal"
              required
              placeholder="1.0000"
              value={ikkValue}
              onChange={(e) => {
                setIkkValue(e.target.value);
                if (errMsg) setErrMsg("");
              }}
              className="font-mono"
            />
            <p className="text-[11px] text-ink-muted">
              Gunakan titik (<code className="font-mono">.</code>) untuk desimal
              · rentang <code className="font-mono">0.0001</code> –{" "}
              <code className="font-mono">10.0000</code> (maks. 4 desimal).
            </p>
          </div>

          {/* Live Impact Preview */}
          {editing && isInputValid && newIkkNum != null && (
            <div className="p-3.5 rounded-[4px] border border-hairline bg-surface-subtle/40 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-2 font-mono font-semibold text-ink-primary">
                  <span>{formatDecimal(oldIkkNum, 4)}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-ink-muted" />
                  <span className={previewTone.text}>
                    {formatDecimal(newIkkNum, 4)}
                  </span>
                </span>
                <span
                  className={`font-mono text-[11px] font-bold ${
                    Math.abs(ikkDelta) < 0.00005
                      ? "text-ink-muted"
                      : ikkDelta > 0
                        ? "text-anomaly-high"
                        : "text-spent"
                  }`}
                >
                  {Math.abs(ikkDelta) < 0.00005
                    ? "Tidak berubah"
                    : `${ikkDelta > 0 ? "+" : ""}${ikkDelta.toFixed(4)} (${
                        ikkDelta > 0 ? "+" : ""
                      }${ikkDeltaPct.toFixed(2)}%)`}
                </span>
              </div>
              <p className="text-[11px] text-ink-muted pt-1.5 border-t border-hairline">
                Ilustrasi terhadap basis nasional (1.0000): harga acuan{" "}
                <strong className="font-mono text-ink-secondary">
                  {formatRupiah(100000)}
                </strong>{" "}
                →{" "}
                <strong className="font-mono text-navy">
                  {formatRupiah(Math.round(100000 * newIkkNum))}
                </strong>
              </p>
            </div>
          )}

          <Textarea
            label="Catatan Referensi BPS (opsional)"
            placeholder="Contoh: Publikasi IKK BPS Tahun 2026, Tabel 3.1"
            value={bpsNote}
            onChange={(e) => {
              setBpsNote(e.target.value);
              if (errMsg) setErrMsg("");
            }}
            rows={2}
          />

          {errMsg && (
            <p className="text-xs text-anomaly-high flex items-start gap-1.5 bg-rose-50 border border-anomaly-high/25 px-3 py-2 rounded-[3px]">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>{errMsg}</span>
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="subtle"
              disabled={updateMutation.isPending}
              onClick={closeEditModal}
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={updateMutation.isPending || !isInputValid}
            >
              {updateMutation.isPending ? "Menyimpan..." : "Simpan IKK"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
