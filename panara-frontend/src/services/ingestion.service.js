import { api } from "@/lib/api";

export const ingestionService = {
  async uploadCsv({
    file,
    fiscalYear,
    budgetCycle = "MURNI",
    onUploadProgress,
  }) {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("fiscal_year", String(fiscalYear));
    formData.append("budget_cycle", budgetCycle);

    const { data } = await api.post("/admin/ingestion/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress,
    });
    return data.result;
  },
  async listJobs(params = {}) {
    const { data } = await api.get("/admin/ingestion/jobs", { params });
    return data.result;
  },
  async getJobDetail(id) {
    const { data } = await api.get(`/admin/ingestion/jobs/${id}`);
    return data.result;
  },
  async updateJobStatus(id, payload) {
    const { data } = await api.patch(
      `/admin/ingestion/jobs/${id}/status`,
      payload,
    );
    return data.result;
  },
};
