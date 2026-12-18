import React from "react";
import { Link } from "react-router-dom";
import { FileText } from "lucide-react";
import { formatDateID } from "@/lib/format";

export function NewsCard({ article }) {
  return (
    <article className="group border-b border-hairline pb-6 flex flex-col">
      <Link to={`/berita/${article.slug}`} className="block">
        {article.cover_image_url ? (
          <div className="aspect-[16/9] bg-surface-subtle overflow-hidden rounded-[2px] mb-4">
            <img
              src={article.cover_image_url}
              alt={article.title}
              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
              loading="lazy"
            />
          </div>
        ) : (
          <div className="aspect-[16/9] bg-navy-soft rounded-[2px] mb-4 flex items-center justify-center border border-hairline">
            <span className="font-mono text-xs uppercase tracking-[0.12em] text-navy/70">
              Civic News · {article.region?.region_code}
            </span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted uppercase tracking-[0.04em] mb-2">
          <span className="font-semibold text-navy">
            {article.region?.name}
          </span>
          <span>·</span>
          <span>{formatDateID(article.published_at)}</span>
        </div>
        <h3 className="text-lg font-semibold text-ink-primary leading-snug group-hover:text-navy transition-colors">
          {article.title}
        </h3>
        <p className="text-sm text-ink-secondary mt-2 line-clamp-2">
          {article.summary}
        </p>
        {article.linked_receipts_count > 0 && (
          <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-gold">
            <FileText className="w-3.5 h-3.5" />
            {article.linked_receipts_count} Nota Kas tertaut
          </p>
        )}
      </Link>
    </article>
  );
}
