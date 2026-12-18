import { api } from "@/lib/api";

export const userService = {
  async getCurrentUser() {
    const { data } = await api.get("/users/me");
    return data.result;
  },
  async updateCurrentUser(payload) {
    const { data } = await api.patch("/users/me", payload);
    return data.result;
  },
  async getCurrentAdmin() {
    const { data } = await api.get("/admins/me");
    return data.result;
  },
  async listAdmins(params = {}) {
    const { data } = await api.get("/admins", { params });
    return data.result;
  },
  async createAdmin(payload) {
    const { data } = await api.post("/admins", payload);
    return data.result;
  },
  async updateAdminStatus(id, payload) {
    const { data } = await api.patch(`/admins/${id}/status`, payload);
    return data.result;
  },

  async uploadAvatar(file) {
    const formData = new FormData();
    formData.append("file", file);

    const res = await api.post("/users/me/avatar", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return res.data?.data ?? res.data;
  },
};
