import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Lottie from "lottie-react";
import { Sparkles, ChevronDown, ChevronUp } from "lucide-react";
import { aiService } from "@/services/ai.service";
import aiLoadingAnim from "@/assets/lottie/ai-loading.json";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/States";

/**
 * On-demand AI Forensic Co-Pilot panel.
 * TIDAK melakukan auto-fetch sebelum tombol diklik demi menghemat kuota LLM.
 */
export function AiCopilotPanel({ receiptId }) {
  const [requested, setRequested] = useState(false);
  const [openJargon, setOpenJargon] = useState(true);

  const { data, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["ai-summary", receiptId],
    queryFn: () => aiService.getReceiptLaymanSummary(receiptId),
    enabled: requested && Boolean(receiptId),
    staleTime: 10 * 60 * 1000,
  });

  return (
    <section className="bg-surface-subtle border-l-2 border-distinct-emphasis p-5 sm:p-6 rounded-[2px]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-distinct-emphasis flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            AI Forensic Co-Pilot
          </p>
          <h3 className="text-base font-semibold text-ink-primary mt-1">
            Rangkuman Nota Kas Ramah Awam
          </h3>
        </div>
        {!requested && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => setRequested(true)}
            className="bg-distinct-emphasis border-distinct-emphasis hover:bg-[#0B5E75]"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Minta Rangkuman AI
          </Button>
        )}
      </div>

      {!requested && (
        <p className="text-sm text-ink-secondary mt-2">
          Klik tombol di atas untuk membaca ringkasan transaksi, kewajaran harga
          terhadap standar zona, dan terjemahan istilah teknis birokrasi (SP2D,
          RUP, KBKI) dalam bahasa sehari-hari.
        </p>
      )}

      {isFetching && (
        <div className="flex items-center gap-3 mt-4 py-3">
          <div className="w-10 h-10 shrink-0">
            <Lottie animationData={aiLoadingAnim} loop />
          </div>
          <p className="text-sm text-ink-secondary">
            AI sedang menganalisis rincian Nota Kas dan membandingkan patokan
            harga zona...
          </p>
        </div>
      )}

      {isError && (
        <div className="mt-4">
          <ErrorState
            error={error}
            onRetry={refetch}
            title="Gagal memuat rangkuman AI"
          />
        </div>
      )}

      {data && !isFetching && (
        <div className="mt-4 space-y-4">
          <p className="text-sm font-semibold text-ink-primary">
            {data.headline}
          </p>
          <p className="text-sm text-ink-secondary leading-relaxed">
            {data.friendly_summary}
          </p>

          {data.key_highlights?.length > 0 && (
            <ul className="space-y-1.5 text-sm text-ink-primary border-t border-hairline pt-3">
              {data.key_highlights.map((h, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-distinct-emphasis font-bold">·</span>
                  <span>{h}</span>
                </li>
              ))}
            </ul>
          )}

          {data.item_explanations?.length > 0 && (
            <div className="border-t border-hairline pt-3 space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted">
                Penjelasan per Item
              </h4>
              {data.item_explanations.map((item, i) => (
                <div
                  key={i}
                  className="bg-pure-white/80 p-3 rounded-[2px] border border-hairline text-xs"
                >
                  <div className="flex flex-wrap justify-between gap-2 font-semibold text-ink-primary">
                    <span>
                      {item.item_name} ({item.quantity_label})
                    </span>
                    <span className="text-distinct-emphasis">
                      {item.status_badge}
                    </span>
                  </div>
                  <p className="text-ink-secondary mt-1">{item.simple_note}</p>
                </div>
              ))}
            </div>
          )}

          {data.jargon_guide?.length > 0 && (
            <div className="border-t border-hairline pt-3">
              <button
                type="button"
                onClick={() => setOpenJargon((v) => !v)}
                className="flex items-center justify-between w-full text-xs font-semibold uppercase tracking-[0.06em] text-ink-secondary cursor-pointer"
              >
                <span>
                  Kamus Mini Istilah Teknis ({data.jargon_guide.length})
                </span>
                {openJargon ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              {openJargon && (
                <dl className="mt-2.5 space-y-2 text-xs">
                  {data.jargon_guide.map((j, i) => (
                    <div key={i}>
                      <dt className="font-mono font-semibold text-navy inline">
                        {j.term}:{" "}
                      </dt>
                      <dd className="text-ink-secondary inline">{j.meaning}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
