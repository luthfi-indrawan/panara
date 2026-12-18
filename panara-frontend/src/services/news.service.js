import { api } from "@/lib/api";

export const newsService = {
  async listPublicNews(params = {}) {
    const { data } = await api.get("/news", { params });
    return data.result;
  },
  async getNewsDetail(slug) {
    const { data } = await api.get(`/news/${encodeURIComponent(slug)}`);
    return data.result;
  },
  async listAdminNews(params = {}) {
    const { data } = await api.get("/admin/news", { params });
    return data.result;
  },
  async createAdminNews(payload) {
    const { data } = await api.post("/admin/news", payload);
    return data.result;
  },
  async updateAdminNews(id, payload) {
    const { data } = await api.put(`/admin/news/${id}`, payload);
    return data.result;
  },
};
