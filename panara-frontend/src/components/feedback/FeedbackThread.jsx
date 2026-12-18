import React, { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ThumbsUp, MessageSquarePlus, ShieldAlert } from "lucide-react";
import { feedbackService } from "@/services/feedback.service";
import { useAuth } from "@/context/AuthContext";
import { useRegionScope } from "@/hooks/useRegionScope";
import { FEEDBACK_CATEGORIES } from "@/lib/constants";
import { formatDateTimeWIB } from "@/lib/format";
import { extractApiError, cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Textarea, Select } from "@/components/ui/Input";
import { CaptchaWidget } from "@/components/ui/CaptchaWidget";
import {
  EditorialSkeleton,
  EmptyState,
  ErrorState,
} from "@/components/ui/States";
import { Pagination } from "@/components/ui/Pagination";
import { Modal } from "@/components/ui/Modal";

export function FeedbackThread({
  targetType, // 'receipt' | 'news'
  targetId, // receipt UUID atau news UUID (juga dipakai sebagai :slug pada GET /news/:slug/feedbacks)
  ownerRegionCode,
  onAdminClarifyClick,
}) {
  const { isAuthenticated, role } = useAuth();
  const { isExactOwnRegion } = useRegionScope();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [category, setCategory] = useState("");
  const [sortBy, setSortBy] = useState("top");
  const [page, setPage] = useState(1);

  const [newCategory, setNewCategory] = useState("PERTANYAAN");
  const [content, setContent] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const [formError, setFormError] = useState("");

  const [moderateTarget, setModerateTarget] = useState(null);
  const [modReason, setModReason] = useState("");

  useEffect(() => {
    setPage(1);
  }, [targetType, targetId]);

  const handleCaptchaVerify = useCallback((token) => {
    setCaptchaToken(token);
  }, []);

  const handleCaptchaExpire = useCallback(() => {
    setCaptchaToken("");
  }, []);

  const resetCaptcha = () => {
    setCaptchaToken("");
    setCaptchaResetKey((prev) => prev + 1);
  };

  const queryKey = ["feedbacks", targetType, targetId, category, sortBy, page];

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey,
    queryFn: () => {
      const params = {
        sort_by: sortBy,
        page,
        limit: 10,
        ...(category ? { category } : {}),
      };
      if (targetType === "receipt") {
        return feedbackService.listReceiptFeedbacks(targetId, params);
      }
      return feedbackService.listNewsFeedbacks(
        { slug: targetId, newsId: targetId },
        params,
      );
    },
    enabled: Boolean(targetId),
  });

  const invalidateThread = () =>
    queryClient.invalidateQueries({
      queryKey: ["feedbacks", targetType, targetId],
    });

  const createMutation = useMutation({
    mutationFn: (payload) => feedbackService.createFeedback(payload),
    onSuccess: () => {
      setContent("");
      setFormError("");
      setPage(1);
      resetCaptcha();
      invalidateThread();
    },
    onError: (err) => {
      setFormError(extractApiError(err).display);
      // Token Turnstile sekali pakai — refresh challenge tanpa remount widget
      resetCaptcha();
    },
  });

  const upvoteMutation = useMutation({
    mutationFn: (feedbackId) => feedbackService.toggleUpvote(feedbackId),
    onSuccess: invalidateThread,
  });

  const closeModerateModal = () => {
    setModerateTarget(null);
    setModReason("");
    moderateMutation.reset();
  };

  const moderateMutation = useMutation({
    mutationFn: ({ id, reason }) =>
      feedbackService.moderateFeedback(id, {
        status: "HIDDEN_MODERATION",
        moderation_reason: reason,
      }),
    onSuccess: () => {
      closeModerateModal();
      invalidateThread();
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!isAuthenticated) {
      navigate("/masuk");
      return;
    }
    if (!targetId) {
      setFormError("ID dokumen target tidak ditemukan.");
      return;
    }
    if (content.trim().length < 5) {
      setFormError("Masukan minimal terdiri dari 5 karakter.");
      return;
    }
    createMutation.mutate({
      receipt_id: targetType === "receipt" ? targetId : null,
      news_id: targetType === "news" ? targetId : null,
      category: newCategory,
      content: content.trim(),
      captcha_token: captchaToken || "dev-missing-captcha-token",
    });
  };

  const handleUpvote = (feedbackId) => {
    if (!isAuthenticated) {
      navigate("/masuk");
      return;
    }
    if (role !== "USER") return;
    upvoteMutation.mutate(feedbackId);
  };

  const canModerate = role === "ADMIN" && isExactOwnRegion(ownerRegionCode);
  const items = data?.data || [];

  const categoryBadgeVariant = (cat) => {
    if (cat === "LAPORKAN_KEJANGGALAN") return "danger";
    if (cat === "APRESIASI") return "normal";
    return "navy";
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-ink-primary pb-3">
        <div>
          <h3 className="text-lg font-semibold text-ink-primary">
            Ruang Feedback & Pengawasan Warga
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
            {data?.metadata?.total_items ?? 0} masukan publik terverifikasi
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
            className="text-xs bg-pure-white border border-border-strong rounded-[2px] px-2.5 py-1.5"
          >
            <option value="">Semua Kategori</option>
            {FEEDBACK_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setPage(1);
            }}
            className="text-xs bg-pure-white border border-border-strong rounded-[2px] px-2.5 py-1.5"
          >
            <option value="top">Suara Terbanyak</option>
            <option value="newest">Terbaru</option>
          </select>
        </div>
      </div>

      {/* Form Warga / CTA Tamu / Aksi Admin */}
      {role === "USER" && (
        <form
          onSubmit={handleSubmit}
          className="bg-pure-white border border-hairline p-5 rounded-[4px] space-y-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
            <MessageSquarePlus className="w-4 h-4 text-navy" />
            Kirim Masukan Baru
          </div>
          <div className="max-w-xs">
            <Select
              label="Kategori"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
            >
              {FEEDBACK_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          </div>
          <Textarea
            label="Pesan / Pertanyaan / Temuan"
            placeholder="Tuliskan masukan yang objektif dan berbasis fakta..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={3}
          />
          <CaptchaWidget
            onVerify={handleCaptchaVerify}
            onExpire={handleCaptchaExpire}
            onError={handleCaptchaExpire}
            resetKey={captchaResetKey}
          />
          {formError && (
            <p className="text-xs text-anomaly-high">{formError}</p>
          )}
          <Button type="submit" disabled={createMutation.isPending}>
            {createMutation.isPending ? "Mengirim..." : "Kirim Feedback"}
          </Button>
        </form>
      )}

      {!isAuthenticated && (
        <div className="p-4 bg-surface-subtle border border-hairline rounded-[2px] flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-ink-secondary">
            Ingin mengirim feedback atau mendukung suara warga pada dokumen ini?
          </span>
          <Button
            variant="primary"
            size="sm"
            onClick={() => navigate("/masuk")}
          >
            Masuk dengan Google
          </Button>
        </div>
      )}

      {canModerate && onAdminClarifyClick && (
        <div className="p-4 bg-gold-soft/60 border-l-2 border-gold flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-ink-primary font-medium">
            Anda masuk sebagai Admin pemilik wilayah ini.
          </span>
          <Button variant="primary" size="sm" onClick={onAdminClarifyClick}>
            Terbitkan Klarifikasi Resmi
          </Button>
        </div>
      )}

      {/* List */}
      {isLoading && <EditorialSkeleton rows={3} />}
      {isError && <ErrorState error={error} onRetry={refetch} />}
      {!isLoading && !isError && items.length === 0 && (
        <EmptyState
          title="Belum ada masukan warga"
          description="Jadilah warga pertama yang mengajukan pertanyaan atau apresiasi."
        />
      )}

      {!isLoading && !isError && items.length > 0 && (
        <div className="divide-y divide-hairline">
          {items.map((fb) => (
            <div key={fb.id} className="py-5 flex gap-4">
              <button
                type="button"
                onClick={() => handleUpvote(fb.id)}
                disabled={role === "ADMIN" || upvoteMutation.isPending}
                className={cn(
                  "shrink-0 w-12 h-14 flex flex-col items-center justify-center rounded-[2px] border text-xs tabular-nums transition-colors cursor-pointer disabled:cursor-default",
                  fb.has_upvoted
                    ? "bg-navy text-ink-inverse border-navy"
                    : "bg-pure-white text-ink-primary border-border-strong hover:border-navy",
                )}
                title={
                  role === "USER"
                    ? "Dukung masukan ini"
                    : "Masuk sebagai warga untuk upvote"
                }
              >
                <ThumbsUp className="w-3.5 h-3.5 mb-0.5" />
                <span className="font-semibold">{fb.upvote_count}</span>
              </button>

              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <Badge variant={categoryBadgeVariant(fb.category)}>
                    {fb.category?.replaceAll("_", " ") || ""}
                  </Badge>
                  <span className="text-xs font-semibold text-ink-primary">
                    {fb.author?.full_name || "Warga"}
                  </span>
                  <span className="text-xs text-ink-muted">
                    · {formatDateTimeWIB(fb.created_at)}
                  </span>
                </div>
                <p className="text-sm text-ink-secondary leading-relaxed whitespace-pre-line">
                  {fb.content}
                </p>

                {canModerate && (
                  <div className="mt-2.5 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setModerateTarget(fb)}
                      className="inline-flex items-center gap-1 text-xs text-anomaly-high hover:underline cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Sembunyikan (Moderasi)
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <Pagination metadata={data?.metadata} onPageChange={setPage} />

      <Modal
        open={Boolean(moderateTarget)}
        onClose={closeModerateModal}
        title="Moderasi Masukan Warga"
        subtitle="Status akan diubah menjadi HIDDEN_MODERATION dan dicatat di log audit."
      >
        <div className="space-y-4">
          <Textarea
            label="Alasan Moderasi (minimal 10 karakter)"
            value={modReason}
            onChange={(e) => setModReason(e.target.value)}
            placeholder="Contoh: Komentar memuat data pribadi yang melanggar UU PDP."
          />
          {moderateMutation.isError && (
            <p className="text-xs text-anomaly-high">
              {extractApiError(moderateMutation.error).display}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="subtle" onClick={closeModerateModal}>
              Batal
            </Button>
            <Button
              variant="danger"
              disabled={
                modReason.trim().length < 10 || moderateMutation.isPending
              }
              onClick={() =>
                moderateMutation.mutate({
                  id: moderateTarget.id,
                  reason: modReason.trim(),
                })
              }
            >
              Konfirmasi Sembunyikan
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
