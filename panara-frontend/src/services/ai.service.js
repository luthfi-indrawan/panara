import { api } from "@/lib/api";

export const aiService = {
  async getReceiptLaymanSummary(receiptId) {
    const { data } = await api.get(`/ai/receipts/${receiptId}/summary`);
    return data.result;
  },
};
