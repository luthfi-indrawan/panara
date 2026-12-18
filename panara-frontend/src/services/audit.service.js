import { api } from "@/lib/api";

export const auditService = {
  async listAdminAuditLogs(params = {}) {
    const { data } = await api.get("/admin/audit-logs", { params });
    return data.result;
  },
  async getEntityAuditTrail(entityId) {
    const { data } = await api.get(`/audit-logs/entities/${entityId}`);
    return data.result;
  },
};
