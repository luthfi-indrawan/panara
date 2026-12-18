import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { newsService } from "@/services/news.service";
import { regionService } from "@/services/region.service";
import { FISCAL_YEARS } from "@/lib/constants";
import { formatDateID } from "@/lib/format";
import { Input, Select } from "@/components/ui/Input";
import { NewsCard } from "@/components/news/NewsCard";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

export default function NewsListPage() {
  const [q, setQ] = useState("");
  const [regionCode, setRegionCode] = useState("");
  const [includeSubregions, setIncludeSubregions] = useState(true);
  const [fiscalYear, setFiscalYear] = useState("");
  const [page, setPage] = useState(1);

  const regionsQuery = useQuery({
    queryKey: ["regions-flat"],
    queryFn: () => regionService.listRegions({ limit: 100 }),
    staleTime: 60 * 60 * 1000,
  });

  const newsQuery = useQuery({
    queryKey: [
      "public-news",
      q,
      regionCode,
      includeSubregions,
      fiscalYear,
      page,
    ],
    queryFn: () =>
      newsService.listPublicNews({
        ...(q ? { q } : {}),
        ...(regionCode
          ? { region_code: regionCode, include_subregions: includeSubregions }
          : {}),
        ...(fiscalYear ? { fiscal_year: Number(fiscalYear) } : {}),
        page,
        limit: 10,
      }),
  });

  const items = newsQuery.data?.data || [];
  const headline = page === 1 && items.length > 0 ? items[0] : null;
  const restItems = headline ? items.slice(1) : items;

  return (
    <div className="max-w-[1280px] mx-auto px-6 lg:px-12 py-10 space-y-10">
      <div className="border-b border-hairline pb-5">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-gold">
          Civic Newsroom
        </p>
        <h1 className="text-3xl sm:text-[40px] font-bold tracking-tight text-ink-primary mt-1">
          Berita & Realisasi Anggaran
        </h1>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <Input
          label="Cari Berita"
          placeholder="Kata kunci judul atau ringkasan..."
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <Select
          label="Wilayah"
          value={regionCode}
          onChange={(e) => {
            setRegionCode(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Seluruh Indonesia</option>
          {(regionsQuery.data?.data || []).map((r) => (
            <option key={r.region_code} value={r.region_code}>
              {r.region_code} — {r.name}
            </option>
          ))}
        </Select>
        <Select
          label="Tahun Anggaran"
          value={fiscalYear}
          onChange={(e) => {
            setFiscalYear(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Semua Tahun</option>
          {FISCAL_YEARS.map((y) => (
            <option key={y} value={y}>
              TA {y}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-xs text-ink-secondary pb-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={includeSubregions}
            onChange={(e) => {
              setIncludeSubregions(e.target.checked);
              setPage(1);
            }}
            className="accent-navy"
          />
          Sertakan sub-wilayah
        </label>
      </div>

      {newsQuery.isLoading && <EditorialSkeleton rows={5} />}
      {newsQuery.isError && (
        <ErrorState error={newsQuery.error} onRetry={newsQuery.refetch} />
      )}
      {!newsQuery.isLoading && !newsQuery.isError && items.length === 0 && (
        <EmptyState title="Belum ada berita anggaran yang sesuai filter" />
      )}

      {/* Large Headline Article */}
      {headline && (
        <Link
          to={`/berita/${headline.slug}`}
          className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-10 border-b border-hairline group items-center"
        >
          <div className="lg:col-span-7">
            {headline.cover_image_url ? (
              <div className="aspect-[16/9] bg-surface-subtle overflow-hidden rounded-[2px]">
                <img
                  src={headline.cover_image_url}
                  alt={headline.title}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                />
              </div>
            ) : (
              <div className="aspect-[16/9] bg-navy rounded-[2px] flex items-center justify-center">
                <span className="font-mono text-xs uppercase tracking-[0.16em] text-gold-bright">
                  Headline Civic News · {headline.region?.region_code}
                </span>
              </div>
            )}
          </div>
          <div className="lg:col-span-5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-navy">
              {headline.region?.name} · {formatDateID(headline.published_at)}
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold leading-tight text-ink-primary group-hover:text-navy transition-colors">
              {headline.title}
            </h2>
            <p className="text-base text-ink-secondary leading-relaxed">
              {headline.summary}
            </p>
            {headline.linked_receipts_count > 0 && (
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-gold pt-1">
                <FileText className="w-4 h-4" />
                Tertaut ke {headline.linked_receipts_count} Nota Kas
                Terverifikasi
              </p>
            )}
          </div>
        </Link>
      )}

      {/* Grid of remaining news */}
      {restItems.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {restItems.map((article) => (
            <NewsCard key={article.id} article={article} />
          ))}
        </div>
      )}

      <Pagination metadata={newsQuery.data?.metadata} onPageChange={setPage} />
    </div>
  );
}
