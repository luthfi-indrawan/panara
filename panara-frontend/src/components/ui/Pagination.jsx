import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./Button";

export function Pagination({ metadata, onPageChange }) {
  if (!metadata || metadata.total_pages <= 1) return null;
  const { page, total_pages, total_items, has_prev, has_next } = metadata;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-hairline text-xs text-ink-secondary">
      <span className="tabular-nums">
        Halaman <strong className="text-ink-primary">{page}</strong> dari{" "}
        <strong className="text-ink-primary">{total_pages}</strong> (
        {total_items} data)
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="subtle"
          size="sm"
          disabled={!has_prev}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Sebelumnya
        </Button>
        <Button
          variant="subtle"
          size="sm"
          disabled={!has_next}
          onClick={() => onPageChange(page + 1)}
        >
          Berikutnya
          <ChevronRight className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
}
