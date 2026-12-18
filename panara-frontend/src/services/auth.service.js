import { api } from "@/lib/api";

export const authService = {
  async userOAuthLogin(idToken) {
    const { data } = await api.post("/auth/user/oauth", { id_token: idToken });
    return data;
  },
  async adminLogin(payload) {
    const { data } = await api.post("/auth/admin/login", payload);
    return data;
  },
  async refresh() {
    const { data } = await api.post("/auth/refresh", {});
    return data;
  },
  async logout() {
    const { data } = await api.post("/auth/logout");
    return data;
  },
  async getActiveSessions() {
    const { data } = await api.get("/auth/sessions");
    return data.result;
  },
  async revokeSession(sessionId) {
    const { data } = await api.delete(`/auth/sessions/${sessionId}`);
    return data.result;
  },
};
