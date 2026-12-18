import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus, Pencil } from "lucide-react";
import { newsService } from "@/services/news.service";
import { NEWS_STATUS_META } from "@/lib/constants";
import { formatDateID } from "@/lib/format";
import { Pagination } from "@/components/ui/Pagination";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";

export default function AdminNewsPage() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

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

  return (
    <div className="space-y-6">
      <div className="border-b border-hairline pb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink-primary">
            Manajemen Civic News
          </h1>
          <p className="text-sm text-ink-secondary mt-0.5">
            Kelola draf dan publikasi berita anggaran wilayah.
          </p>
        </div>
        <Link
          to="/admin/berita/baru"
          className="inline-flex items-center gap-2 bg-navy text-ink-inverse text-sm font-medium px-4 py-2 rounded-[2px] hover:bg-navy-hover"
        >
          <Plus className="w-4 h-4" /> Tulis Berita Baru
        </Link>
      </div>

      <div className="flex gap-2">
        {["", "DRAFT", "PUBLISHED", "ARCHIVED"].map((s) => (
          <button
            key={s || "ALL"}
            type="button"
            onClick={() => {
              setStatus(s);
              setPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-[2px] border cursor-pointer ${
              status === s
                ? "bg-navy text-white border-navy"
                : "bg-pure-white text-ink-secondary border-hairline"
            }`}
          >
            {s || "SEMUA"}
          </button>
        ))}
      </div>

      {listQuery.isLoading && <EditorialSkeleton rows={5} />}
      {listQuery.isError && (
        <ErrorState error={listQuery.error} onRetry={listQuery.refetch} />
      )}
      {rows.length === 0 && !listQuery.isLoading && (
        <EmptyState title="Belum ada berita" />
      )}
      {rows.length > 0 && (
        <div className="divide-y divide-hairline bg-pure-white border border-hairline rounded-[4px]">
          {rows.map((a) => {
            const meta = NEWS_STATUS_META[a.status] || {
              label: a.status,
              className: "bg-surface-subtle",
            };
            return (
              <div
                key={a.id}
                className="p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span
                      className={`px-2 py-0.5 text-[10px] font-semibold rounded-[2px] ${meta.className}`}
                    >
                      {meta.label}
                    </span>
                    <span className="text-xs text-ink-muted">
                      TA {a.fiscal_year} ·{" "}
                      {formatDateID(a.updated_at || a.published_at)}
                    </span>
                  </div>
                  <p className="font-semibold text-sm text-ink-primary">
                    {a.title}
                  </p>
                  <p className="text-xs font-mono text-ink-muted">{a.slug}</p>
                </div>
                <Link
                  to={`/admin/berita/${a.id}/edit`}
                  state={{ article: a }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-navy hover:underline"
                >
                  <Pencil className="w-3.5 h-3.5" /> Edit
                </Link>
              </div>
            );
          })}
        </div>
      )}

      <Pagination metadata={listQuery.data?.metadata} onPageChange={setPage} />
    </div>
  );
}
