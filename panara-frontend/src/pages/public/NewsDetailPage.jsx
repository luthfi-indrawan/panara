import React from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ReceiptText } from "lucide-react";
import { newsService } from "@/services/news.service";
import { sanitizeNewsHtml } from "@/lib/sanitize";
import { formatDateID, formatRupiah } from "@/lib/format";
import { FeedbackThread } from "@/components/feedback/FeedbackThread";
import { EditorialSkeleton, ErrorState } from "@/components/ui/States";

export default function NewsDetailPage() {
  const { slug } = useParams();

  const newsQuery = useQuery({
    queryKey: ["news-detail", slug],
    queryFn: () => newsService.getNewsDetail(slug),
    enabled: Boolean(slug),
  });

  if (newsQuery.isLoading) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-12">
        <EditorialSkeleton rows={8} />
      </div>
    );
  }

  if (newsQuery.isError) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-12 space-y-4">
        <Link
          to="/berita"
          className="inline-flex items-center gap-1.5 text-sm text-navy hover:underline"
        >
          <ArrowLeft className="w-4 h-4" /> Kembali ke Berita
        </Link>
        <ErrorState error={newsQuery.error} onRetry={newsQuery.refetch} />
      </div>
    );
  }

  const article = newsQuery.data;
  const safeHtml = sanitizeNewsHtml(article?.content || "");

  return (
    <article className="max-w-3xl mx-auto px-6 py-10 space-y-8">
      <Link
        to="/berita"
        className="inline-flex items-center gap-1.5 text-sm text-ink-secondary hover:text-navy"
      >
        <ArrowLeft className="w-4 h-4" /> Kembali ke Civic News
      </Link>

      <header className="space-y-3 border-b border-hairline pb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-gold">
          {article.region?.name} · TA {article.fiscal_year} ·{" "}
          {formatDateID(article.published_at)}
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold leading-tight text-ink-primary">
          {article.title}
        </h1>
        <p className="text-base text-ink-secondary leading-relaxed">
          {article.summary}
        </p>
        <p className="text-xs text-ink-muted pt-1">
          Oleh {article.author?.full_name || "Redaksi Civic News"}
          {article.author?.department_name
            ? ` — ${article.author.department_name}`
            : ""}
        </p>
      </header>

      {article.cover_image_url && (
        <img
          src={article.cover_image_url}
          alt={article.title}
          className="w-full rounded-[2px] border border-hairline"
        />
      )}

      <div
        className="civic-prose"
        dangerouslySetInnerHTML={{ __html: safeHtml }}
      />

      {/* Linked Receipts */}
      {article.linked_receipts?.length > 0 && (
        <section className="bg-surface-subtle border border-hairline p-5 rounded-[4px] space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-[0.06em] text-navy flex items-center gap-2">
            <ReceiptText className="w-4 h-4 text-gold" />
            Nota Kas Tertaut ({article.linked_receipts.length})
          </h2>
          <div className="divide-y divide-hairline">
            {article.linked_receipts.map((r) => (
              <Link
                key={r.id}
                to={`/nota-kas/${r.id}`}
                className="py-3 flex flex-wrap items-center justify-between gap-2 hover:text-navy"
              >
                <div>
                  <p className="text-sm font-medium text-ink-primary">
                    {r.title}
                  </p>
                  <p className="text-xs font-mono text-ink-muted">
                    {r.sp2d_number} · {r.vendor_name}
                  </p>
                </div>
                <span className="font-mono text-sm font-semibold tabular-nums text-navy">
                  {formatRupiah(r.total_amount)}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <FeedbackThread
        targetType="news"
        targetId={article.id}
        targetSlug={article.slug}
        ownerRegionCode={article.region?.region_code}
      />
    </article>
  );
}
