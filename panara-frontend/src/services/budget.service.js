import { api } from "@/lib/api";

export const budgetService = {
  async getMacroSummary(params) {
    const { data } = await api.get("/budgets/macro-summary", { params });
    return data.result;
  },
  async getSankey(params) {
    const { data } = await api.get("/budgets/sankey", { params });
    return data.result;
  },
  async listSectorBudgets(params) {
    const { data } = await api.get("/budgets", { params });
    return data.result;
  },
  async upsertSectorBudget(payload) {
    const { data } = await api.post("/budgets", payload);
    return data.result;
  },
  async updateSectorBudget(id, payload) {
    const { data } = await api.put(`/budgets/${id}`, payload);
    return data.result;
  },
};
