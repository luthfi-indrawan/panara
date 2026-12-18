import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Plus,
  Pencil,
  Newspaper,
  Search,
  RefreshCw,
  RotateCcw,
  X,
  Copy,
  Check,
  ExternalLink,
  Calendar,
  ArrowUpDown,
  FileEdit,
  Globe,
  Archive,
} from "lucide-react";
import { newsService } from "@/services/news.service";
import { FISCAL_YEARS, NEWS_STATUS_META } from "@/lib/constants";
import { formatDateID } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

const STATUS_TABS = ["", "DRAFT", "PUBLISHED", "ARCHIVED"];

const STATUS_ICON_META = {
  PUBLISHED: {
    Icon: Globe,
    boxClass: "bg-emerald-50 border-spent/25 text-spent",
  },
  DRAFT: {
    Icon: FileEdit,
    boxClass: "bg-gold-soft/60 border-gold/30 text-[#8C6418]",
  },
  ARCHIVED: {
    Icon: Archive,
    boxClass: "bg-surface-subtle border-hairline text-ink-muted",
  },
};

const getStatusLabel = (s) => {
  if (!s) return "SEMUA";
  return NEWS_STATUS_META[s]?.label || s;
};

const getArticleTimestamp = (article) => {
  const raw = article?.updated_at || article?.published_at;
  if (!raw) return 0;
  const ts = new Date(raw).getTime();
  return Number.isFinite(ts) ? ts : 0;
};

export default function AdminNewsPage() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [sortOption, setSortOption] = useState("date:desc");
  const [copiedSlugId, setCopiedSlugId] = useState(null);

  const listQuery = useQuery({
    queryKey: ["admin-news", status, page],
    queryFn: () =>
      newsService.listAdminNews({
        ...(status ? { status } : {}),
        page,
        limit: 15,
      }),
  });

  const rows = listQuery.data?.data || [];
  const metadata = listQuery.data?.metadata;
  const totalItems = metadata?.total_items ?? rows.length;
  const isPaginated = totalItems > rows.length;

  const yearOptions = useMemo(() => {
    const years = new Set(FISCAL_YEARS.map((y) => Number(y)));
    rows.forEach((a) => {
      if (a.fiscal_year) years.add(Number(a.fiscal_year));
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [rows]);

  const pageSummary = useMemo(() => {
    return rows.reduce(
      (acc, a) => {
        if (a.status === "PUBLISHED") acc.published += 1;
        else if (a.status === "DRAFT") acc.draft += 1;
        else if (a.status === "ARCHIVED") acc.archived += 1;
        return acc;
      },
      { published: 0, draft: 0, archived: 0 },
    );
  }, [rows]);

  const processedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = rows.filter((a) => {
      if (yearFilter && String(a.fiscal_year) !== yearFilter) return false;
      if (!q) return true;
      return [a.title, a.slug]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });

    const [field, dir] = sortOption.split(":");
    const mult = dir === "desc" ? -1 : 1;

    return [...filtered].sort((a, b) => {
      if (field === "date") {
        return (getArticleTimestamp(a) - getArticleTimestamp(b)) * mult;
      }
      if (field === "title") {
        return (
          String(a.title || "").localeCompare(String(b.title || ""), "id") *
          mult
        );
      }
      if (field === "year") {
        return (
          ((Number(a.fiscal_year) || 0) - (Number(b.fiscal_year) || 0)) * mult
        );
      }
      return 0;
    });
  }, [rows, searchQuery, yearFilter, sortOption]);

  const handleCopySlug = async (id, slug) => {
    try {
      await navigator.clipboard.writeText(String(slug));
      setCopiedSlugId(id);
      setTimeout(() => {
        setCopiedSlugId((prev) => (prev === id ? null : prev));
      }, 1500);
    } catch {
      // Abaikan jika browser memblokir clipboard API
    }
  };

  const hasLocalFilters = Boolean(
    searchQuery.trim() || yearFilter || sortOption !== "date:desc",
  );
  const hasAnyFilter = Boolean(status || hasLocalFilters);

  const resetAllFilters = () => {
    setStatus("");
    setSearchQuery("");
    setYearFilter("");
    setSortOption("date:desc");
    setPage(1);
  };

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
                <Newspaper className="w-3 h-3" />
                Ruang Redaksi Wilayah
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/75 font-mono tabular-nums">
                {totalItems} artikel
                {status ? ` (${getStatusLabel(status)})` : ""}
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Manajemen Civic News
            </h1>
            <p className="text-xs sm:text-sm text-white/80 max-w-2xl">
              Kelola draf, publikasi, dan arsip berita anggaran wilayah.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to="/admin/berita/baru"
              className="inline-flex items-center gap-2 text-xs font-semibold bg-gold text-[#0F2544] px-3.5 py-2 rounded-[3px] hover:brightness-105 transition"
            >
              <Plus className="w-4 h-4" /> Tulis Berita Baru
            </Link>
            <Button
              type="button"
              variant="subtle"
              size="sm"
              onClick={() => listQuery.refetch()}
              disabled={listQuery.isFetching}
              className="bg-white/10 border-white/25 text-white hover:bg-white/20"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  listQuery.isFetching ? "animate-spin" : ""
                }`}
              />
              Muat Ulang
            </Button>
          </div>
        </div>
      </header>

      {/* Summary Strip */}
      {!listQuery.isLoading && !listQuery.isError && rows.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-pure-white border border-hairline border-l-4 border-l-navy rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted flex items-center gap-1.5">
              <Newspaper className="w-3.5 h-3.5 text-navy" /> Total Artikel
            </p>
            <p className="text-xl font-bold text-navy font-mono tabular-nums mt-1">
              {totalItems}
            </p>
            {status && (
              <p className="text-[10.5px] text-ink-muted font-mono mt-0.5">
                Filter: {getStatusLabel(status)}
              </p>
            )}
          </div>

          <div className="bg-pure-white border border-hairline border-l-4 border-l-spent rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-spent" /> Published
              {isPaginated && (!status || status === "PUBLISHED")
                ? " (Hal.)"
                : ""}
            </p>
            <p
              className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                status && status !== "PUBLISHED"
                  ? "text-ink-muted"
                  : "text-spent"
              }`}
            >
              {status && status !== "PUBLISHED" ? "—" : pageSummary.published}
            </p>
          </div>

          <div className="bg-pure-white border border-hairline border-l-4 border-l-gold rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted flex items-center gap-1.5">
              <FileEdit className="w-3.5 h-3.5 text-gold" /> Draft
              {isPaginated && (!status || status === "DRAFT") ? " (Hal.)" : ""}
            </p>
            <p
              className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                status && status !== "DRAFT"
                  ? "text-ink-muted"
                  : "text-[#8C6418]"
              }`}
            >
              {status && status !== "DRAFT" ? "—" : pageSummary.draft}
            </p>
          </div>

          <div className="bg-pure-white border border-hairline border-l-4 border-l-slate-300 rounded-[4px] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted flex items-center gap-1.5">
              <Archive className="w-3.5 h-3.5 text-ink-muted" /> Archived
              {isPaginated && (!status || status === "ARCHIVED")
                ? " (Hal.)"
                : ""}
            </p>
            <p
              className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                status && status !== "ARCHIVED"
                  ? "text-ink-muted"
                  : "text-ink-primary"
              }`}
            >
              {status && status !== "ARCHIVED" ? "—" : pageSummary.archived}
            </p>
          </div>
        </div>
      )}

      {/* Status Tabs & Search Toolbar */}
      <div className="bg-pure-white border border-hairline rounded-[6px] p-4 space-y-3.5 shadow-[0_1px_2px_rgba(15,37,68,0.03)]">
        <div
          role="tablist"
          aria-label="Filter status berita"
          className="flex flex-wrap items-center gap-2 border-b border-hairline pb-3"
        >
          {STATUS_TABS.map((s) => {
            const active = status === s;
            return (
              <button
                key={s || "ALL"}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setStatus(s);
                  setPage(1);
                }}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-[4px] border transition cursor-pointer ${
                  active
                    ? "bg-navy text-white border-navy shadow-sm"
                    : "bg-pure-white text-ink-secondary border-hairline hover:border-border-strong hover:text-ink-primary"
                }`}
              >
                {getStatusLabel(s)}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="flex-1 min-w-0 lg:max-w-md">
            <label
              htmlFor="news-search"
              className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
            >
              Cari Artikel{isPaginated ? " (Hal. Ini)" : ""}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="news-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Judul atau slug berita..."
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

          <div className="flex flex-wrap sm:flex-nowrap items-end gap-2.5">
            <div className="w-36 shrink-0">
              <label
                htmlFor="news-year-filter"
                className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
              >
                Tahun{isPaginated ? " (Hal.)" : ""}
              </label>
              <select
                id="news-year-filter"
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm font-mono text-ink-primary focus:outline-none focus:border-navy"
              >
                <option value="">Semua TA</option>
                {yearOptions.map((y) => (
                  <option key={y} value={String(y)}>
                    TA {y}
                  </option>
                ))}
              </select>
            </div>

            <div className="w-44 shrink-0">
              <label
                htmlFor="news-sort"
                className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
              >
                <ArrowUpDown className="w-3 h-3" /> Urutkan
                {isPaginated ? " (Hal.)" : ""}
              </label>
              <select
                id="news-sort"
                value={sortOption}
                onChange={(e) => setSortOption(e.target.value)}
                className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm text-ink-primary focus:outline-none focus:border-navy"
              >
                <option value="date:desc">Terbaru</option>
                <option value="date:asc">Terlama</option>
                <option value="title:asc">Judul (A–Z)</option>
                <option value="year:desc">TA Terbaru</option>
              </select>
            </div>

            {hasAnyFilter && (
              <Button
                type="button"
                variant="subtle"
                onClick={resetAllFilters}
                className="h-10 shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* States & List */}
      {listQuery.isLoading && <EditorialSkeleton rows={5} />}
      {listQuery.isError && (
        <ErrorState error={listQuery.error} onRetry={listQuery.refetch} />
      )}
      {!listQuery.isLoading && !listQuery.isError && rows.length === 0 && (
        <EmptyState
          title="Belum ada berita"
          description={
            status
              ? `Tidak ada artikel dengan status ${getStatusLabel(status)}.`
              : "Mulai publikasikan laporan atau temuan anggaran wilayah Anda."
          }
          action={
            status ? (
              <Button type="button" variant="subtle" onClick={resetAllFilters}>
                <RotateCcw className="w-3.5 h-3.5" /> Tampilkan Semua Status
              </Button>
            ) : (
              <Link
                to="/admin/berita/baru"
                className="inline-flex items-center gap-2 bg-navy text-ink-inverse text-xs font-semibold px-4 py-2 rounded-[3px] hover:bg-navy-hover transition"
              >
                <Plus className="w-4 h-4" /> Tulis Berita Pertama
              </Link>
            )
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
              berita
              {hasLocalFilters && isPaginated
                ? " (filter pada halaman aktif)"
                : ""}
            </span>
            {status && (
              <span className="px-2 py-0.5 rounded-full bg-navy/5 border border-navy/10 font-mono text-[11px] text-navy">
                status: {status}
              </span>
            )}
          </div>

          {processedRows.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <p className="text-sm font-semibold text-ink-primary">
                Tidak ada artikel yang cocok dengan filter aktif
              </p>
              <p className="text-xs text-ink-muted mt-1">
                {isPaginated
                  ? "Coba ubah kata kunci atau periksa halaman berikutnya."
                  : "Coba ubah kata kunci pencarian atau tahun anggaran."}
              </p>
              <Button
                type="button"
                variant="subtle"
                size="sm"
                onClick={() => {
                  setSearchQuery("");
                  setYearFilter("");
                }}
                className="mt-3"
              >
                Hapus Filter Halaman
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-hairline">
              {processedRows.map((a) => {
                const meta = NEWS_STATUS_META[a.status] || {
                  label: a.status,
                  className: "bg-surface-subtle text-ink-secondary",
                };
                const iconMeta = STATUS_ICON_META[a.status] || {
                  Icon: Newspaper,
                  boxClass: "bg-surface-subtle border-hairline text-ink-muted",
                };
                const StatusIcon = iconMeta.Icon;
                const displayDate = a.updated_at || a.published_at;
                const dateLabel = a.updated_at ? "Diperbarui" : "Terbit";
                const canViewPublic =
                  a.status === "PUBLISHED" && Boolean(a.slug);

                return (
                  <article
                    key={a.id}
                    className="group p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-surface-subtle/50 transition-colors"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div
                        className={`w-9 h-9 rounded-[4px] border shrink-0 flex items-center justify-center mt-0.5 ${iconMeta.boxClass}`}
                      >
                        <StatusIcon className="w-4 h-4" />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 text-[10.5px] font-semibold rounded-[3px] ${meta.className}`}
                          >
                            {meta.label}
                          </span>
                          <span className="inline-flex px-2 py-0.5 rounded-[3px] bg-navy/5 border border-navy/10 font-mono text-[10.5px] font-semibold text-navy">
                            TA {a.fiscal_year}
                          </span>
                          {displayDate && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted font-mono">
                              <Calendar className="w-3 h-3 shrink-0" />
                              {dateLabel} {formatDateID(displayDate)}
                            </span>
                          )}
                        </div>

                        <Link
                          to={`/admin/berita/${a.id}/edit`}
                          state={{ article: a }}
                          className="block font-bold text-sm sm:text-base text-ink-primary group-hover:text-navy transition line-clamp-2 sm:line-clamp-1"
                          title={a.title}
                        >
                          {a.title}
                        </Link>

                        {a.slug && (
                          <button
                            type="button"
                            onClick={() => handleCopySlug(a.id, a.slug)}
                            title={`Salin slug: ${a.slug}`}
                            className="inline-flex items-center gap-1.5 text-[11px] font-mono text-ink-muted hover:text-navy max-w-full cursor-pointer"
                          >
                            {copiedSlugId === a.id ? (
                              <>
                                <Check className="w-3 h-3 text-spent shrink-0" />
                                <span className="text-spent font-semibold">
                                  Slug tersalin
                                </span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3 shrink-0" />
                                <span className="truncate">
                                  /berita/{a.slug}
                                </span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0 sm:pl-2">
                      {canViewPublic && (
                        <Link
                          to={`/berita/${a.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[3px] border border-hairline bg-pure-white text-navy text-xs font-semibold hover:border-navy/40 hover:bg-navy/5 transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Publik
                        </Link>
                      )}
                      <Link
                        to={`/admin/berita/${a.id}/edit`}
                        state={{ article: a }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-[3px] bg-navy text-white text-xs font-semibold hover:bg-navy-hover transition"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {!listQuery.isLoading && !listQuery.isError && rows.length > 0 && (
        <Pagination metadata={metadata} onPageChange={setPage} />
      )}
    </div>
  );
}
