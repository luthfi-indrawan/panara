import { api } from "@/lib/api";

export const regionService = {
  async listRegions(params = {}) {
    const { data } = await api.get("/regions", { params });
    return data.result;
  },
  async getRegionsTree() {
    const { data } = await api.get("/regions/tree");
    return data.result;
  },
  async getRegionDetail(regionCode) {
    const { data } = await api.get(
      `/regions/${encodeURIComponent(regionCode)}`,
    );
    return data.result;
  },
  async updateRegionIkk(regionCode, payload) {
    const { data } = await api.patch(
      `/regions/${encodeURIComponent(regionCode)}/ikk`,
      payload,
    );
    return data.result;
  },
};
