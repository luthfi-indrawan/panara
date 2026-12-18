import { api } from "@/lib/api";

export const receiptService = {
  async listPublicReceipts(params = {}) {
    const { data } = await api.get("/receipts", { params });
    return data.result;
  },
  async getReceiptDetail(id) {
    const { data } = await api.get(`/receipts/${id}`);
    return data.result;
  },
  async listPriceAnomalies(params = {}) {
    const { data } = await api.get("/receipts/anomalies", { params });
    return data.result;
  },
  async listAdminReceipts(params = {}) {
    const { data } = await api.get("/admin/receipts", { params });
    return data.result;
  },
  async createAdminReceipt(payload) {
    const { data } = await api.post("/admin/receipts", payload);
    return data.result;
  },
  async updateAdminReceipt(id, payload) {
    const { data } = await api.put(`/admin/receipts/${id}`, payload);
    return data.result;
  },
  async publishAdminReceipts(receiptIds) {
    const { data } = await api.post("/admin/receipts/publish", {
      receipt_ids: receiptIds,
    });
    return data.result;
  },
  async archiveAdminReceipt(id, reason = "") {
    const { data } = await api.delete(`/admin/receipts/${id}`, {
      data: reason ? { reason } : {},
    });
    return data.result;
  },
};
