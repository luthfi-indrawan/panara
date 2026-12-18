export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  "https://panara-backend-plum.vercel.app/api/v1"
).replace(/\/+$/, "");

export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";
export const CAPTCHA_SITE_KEY = import.meta.env.VITE_CAPTCHA_SITE_KEY || "";

export const FISCAL_YEARS = [2026, 2025, 2024];

export const BUDGET_CYCLES = [
  { value: "MURNI", label: "APBN/APBD Murni" },
  { value: "PERUBAHAN", label: "Perubahan" },
];

export const FLAG_STATUS_META = {
  NORMAL: {
    label: "Harga Wajar",
    className: "bg-normal-bg text-normal",
  },
  HIGH_DEVIATION: {
    label: "Deviasi Tinggi",
    className: "bg-anomaly-high-bg text-anomaly-high",
  },
  CLARIFIED: {
    label: "Terklarifikasi",
    className: "bg-clarified-bg text-clarified",
  },
};

export const FEEDBACK_CATEGORIES = [
  { value: "APRESIASI", label: "Apresiasi" },
  { value: "PERTANYAAN", label: "Pertanyaan" },
  { value: "LAPORKAN_KEJANGGALAN", label: "Laporkan Kejanggalan" },
];

export const INGESTION_STATUS_META = {
  PROCESSING: { label: "Memproses", className: "bg-navy-soft text-navy" },
  STAGING: {
    label: "Siap Ditinjau",
    className: "bg-anomaly-warn-bg text-anomaly-warn",
  },
  APPROVED: {
    label: "Disetujui (Menunggu 00.00 WIB)",
    className: "bg-clarified-bg text-clarified",
  },
  REJECTED: {
    label: "Ditolak",
    className: "bg-anomaly-high-bg text-anomaly-high",
  },
  SYNCED: { label: "Tersinkron", className: "bg-normal-bg text-normal" },
  COMPLETED: { label: "Selesai", className: "bg-normal-bg text-normal" },
  FAILED: { label: "Gagal", className: "bg-anomaly-high-bg text-anomaly-high" },
};

export const RECEIPT_STATUS_META = {
  STAGING: {
    label: "STAGING",
    className: "bg-anomaly-warn-bg text-anomaly-warn",
  },
  PUBLISHED: { label: "PUBLISHED", className: "bg-normal-bg text-normal" },
  ARCHIVED: {
    label: "ARCHIVED",
    className: "bg-surface-subtle text-ink-muted",
  },
};

export const NEWS_STATUS_META = {
  DRAFT: { label: "DRAFT", className: "bg-anomaly-warn-bg text-anomaly-warn" },
  PUBLISHED: { label: "PUBLISHED", className: "bg-normal-bg text-normal" },
  ARCHIVED: {
    label: "ARCHIVED",
    className: "bg-surface-subtle text-ink-muted",
  },
};

export const AUDIT_ACTIONS = [
  "CREATE",
  "UPDATE",
  "PUBLISH",
  "ARCHIVE",
  "CLARIFY",
  "RECONCILE",
];

export const AUDIT_ENTITY_TYPES = [
  "RECEIPT",
  "BUDGET",
  "CLARIFICATION",
  "NEWS",
  "FEEDBACK_MODERATION",
  "ADMIN",
  "REGION_IKK",
  "INGESTION_JOB",
];
