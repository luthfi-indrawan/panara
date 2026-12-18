import { api } from "@/lib/api";

// Catatan Celah API Contract #1:
// Endpoint tertulis GET /api/v1/news/:slug/feedbacks, namun deskripsi parameter meminta news_id (UUID).
// Ubah nilai ini menjadi 'id' apabila backend mengharapkan UUID news.id alih-alih slug.
const NEWS_FEEDBACK_IDENTIFIER_MODE = "slug";

export const feedbackService = {
  async listReceiptFeedbacks(receiptId, params = {}) {
    const { data } = await api.get(`/receipts/${receiptId}/feedbacks`, {
      params,
    });
    return data.result;
  },
  async listNewsFeedbacks({ slug, newsId }, params = {}) {
    const identifier = NEWS_FEEDBACK_IDENTIFIER_MODE === "id" ? newsId : slug;
    const { data } = await api.get(
      `/news/${encodeURIComponent(identifier)}/feedbacks`,
      {
        params,
      },
    );
    return data.result;
  },
  async createFeedback(payload) {
    const { data } = await api.post("/feedbacks", payload);
    return data.result;
  },
  async toggleUpvote(feedbackId) {
    const { data } = await api.post(`/feedbacks/${feedbackId}/upvote`);
    return data.result;
  },
  async moderateFeedback(feedbackId, payload) {
    const { data } = await api.patch(
      `/admin/feedbacks/${feedbackId}/moderation`,
      payload,
    );
    return data.result;
  },
  async createOfficialClarification(
    receiptId,
    { statement, feedbackId, markItemsClarified = true, attachment },
  ) {
    const formData = new FormData();
    formData.append("statement", statement);
    formData.append("mark_items_clarified", String(markItemsClarified));
    if (feedbackId) formData.append("feedback_id", feedbackId);
    if (attachment) formData.append("attachment", attachment);

    const { data } = await api.post(
      `/admin/receipts/${receiptId}/clarifications`,
      formData,
      {
        headers: { "Content-Type": "multipart/form-data" },
      },
    );
    return data.result;
  },
  async updateOfficialClarification(
    clarificationId,
    { statement, attachment },
  ) {
    const formData = new FormData();
    formData.append("statement", statement);
    if (attachment) formData.append("attachment", attachment);

    const { data } = await api.put(
      `/admin/clarifications/${clarificationId}`,
      formData,
      {
        headers: { "Content-Type": "multipart/form-data" },
      },
    );
    return data.result;
  },
};
