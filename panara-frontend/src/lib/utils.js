import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export function getRegionLevelFromCode(regionCode) {
  if (!regionCode) return null;
  if (regionCode === "00") return 1;
  if (/^\d{2}$/.test(regionCode)) return 2;
  if (/^\d{2}\.\d{2}$/.test(regionCode)) return 3;
  return null;
}

export function getRegionLevelLabel(level) {
  if (level === 1) return "Pemerintah Pusat";
  if (level === 2) return "Pemerintah Provinsi";
  if (level === 3) return "Pemerintah Kab/Kota";
  return "Wilayah";
}

export function extractApiError(
  error,
  fallback = "Terjadi kesalahan saat menghubungi server.",
) {
  const data = error?.response?.data;
  if (data && typeof data === "object") {
    const code = data.code || error?.response?.status;
    const message = data.message || fallback;
    const detail = data.error || "";
    return {
      code,
      message,
      detail,
      display: detail ? `${message} — ${detail}` : message,
    };
  }
  if (error?.message === "Network Error") {
    return {
      code: 0,
      message: "Tidak dapat terhubung ke server PANARA.",
      detail: "Periksa koneksi internet atau konfigurasi VITE_API_BASE_URL.",
      display:
        "Tidak dapat terhubung ke server PANARA. Periksa koneksi internet Anda.",
    };
  }
  return {
    code: error?.response?.status || 0,
    message: error?.message || fallback,
    detail: "",
    display: error?.message || fallback,
  };
}

export function safeJsonParse(raw) {
  try {
    return { ok: true, value: JSON.parse(raw), error: null };
  } catch (err) {
    return { ok: false, value: null, error: err.message };
  }
}
