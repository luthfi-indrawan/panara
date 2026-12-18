import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Save,
  Newspaper,
  Image as ImageIcon,
  UploadCloud,
  Trash2,
  Link2,
  Search,
  X,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Eye,
  Heading2,
  Bold,
  Italic,
  List,
  Quote,
  Pilcrow,
  Clock,
  ReceiptText,
  ExternalLink,
  CheckCircle2,
} from "lucide-react";
import { newsService } from "@/services/news.service";
import { receiptService } from "@/services/receipt.service";
import { FISCAL_YEARS } from "@/lib/constants";
import { formatRupiahCompact } from "@/lib/format";
import { extractApiError } from "@/lib/utils";
import { Input, Textarea } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EditorialSkeleton, ErrorState } from "@/components/ui/States";

const MAX_COVER_BYTES = 5 * 1024 * 1024; // 5 MB

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "")
  .trim()
  .replace(/\/+$/, "");
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();
const SUPABASE_EVIDENCE_BUCKET = (
  import.meta.env.VITE_SUPABASE_EVIDENCE_BUCKET || "PANARA-public-evidence"
).trim();
const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

const ALLOWED_IMAGE_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const ALLOWED_EXT_TO_MIME = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

const STATUS_META = {
  DRAFT: {
    label: "DRAFT",
    variant: "warn",
    desc: "Hanya terlihat oleh admin; belum tampil di portal publik.",
  },
  PUBLISHED: {
    label: "PUBLISHED",
    variant: "normal",
    desc: "Tayang langsung di portal publik dan dapat dibaca warga.",
  },
  ARCHIVED: {
    label: "ARCHIVED",
    variant: "neutral",
    desc: "Disimpan sebagai arsip; tidak ditampilkan di feed utama.",
  },
};

const formatFileSize = (bytes) => {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
};

const resolveImageMeta = (file) => {
  const mime = String(file?.type || "").toLowerCase();
  if (ALLOWED_IMAGE_TYPES[mime]) {
    return { contentType: mime, ext: ALLOWED_IMAGE_TYPES[mime] };
  }
  const extMatch = String(file?.name || "")
    .toLowerCase()
    .match(/\.([a-z0-9]+)$/);
  const rawExt = extMatch?.[1] || "";
  if (ALLOWED_EXT_TO_MIME[rawExt]) {
    return {
      contentType: ALLOWED_EXT_TO_MIME[rawExt],
      ext: rawExt === "jpeg" ? "jpg" : rawExt,
    };
  }
  return null;
};

const stripHtmlToText = (html = "") => {
  if (!html) return "";
  if (typeof DOMParser !== "undefined") {
    const doc = new DOMParser().parseFromString(String(html), "text/html");
    return (doc.body?.textContent || "").replace(/\s+/g, " ").trim();
  }
  return String(html)
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};

const slugifyPreview = (title = "") =>
  String(title)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 72);

const isValidHttpsUrl = (value) => {
  const trimmed = String(value || "").trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
};

const shortenId = (value) => {
  const s = String(value || "").trim();
  if (s.length <= 13) return s;
  return `${s.slice(0, 8)}…${s.slice(-4)}`;
};

const createUploadError = (message) => {
  const err = new Error(message);
  err.isCoverUploadError = true;
  return err;
};

const uploadCoverToSupabase = async ({ file, fiscalYear, title }) => {
  if (!isSupabaseConfigured) {
    throw createUploadError(
      "Konfigurasi Supabase belum lengkap. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di file .env.",
    );
  }

  const meta = resolveImageMeta(file);
  if (!meta) {
    throw createUploadError(
      "Format gambar tidak didukung. Gunakan JPG, PNG, WebP, atau GIF.",
    );
  }

  const safeSlug = (slugifyPreview(title) || "berita").slice(0, 48);
  const uniquePart =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);

  const objectPath = `news-covers/${fiscalYear}/${Date.now()}-${safeSlug}-${uniquePart}.${meta.ext}`;
  const encodedBucket = encodeURIComponent(SUPABASE_EVIDENCE_BUCKET);
  const encodedPath = objectPath.split("/").map(encodeURIComponent).join("/");
  const uploadEndpoint = `${SUPABASE_URL}/storage/v1/object/${encodedBucket}/${encodedPath}`;

  let res;
  try {
    res = await fetch(uploadEndpoint, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        "Content-Type": meta.contentType,
        "x-upsert": "false",
      },
      body: file,
    });
  } catch {
    throw createUploadError(
      "Gagal terhubung ke Supabase Storage. Periksa koneksi jaringan atau URL Supabase.",
    );
  }

  if (!res.ok) {
    let detail = "";
    let statusCode = "";
    try {
      const errBody = await res.json();
      detail = errBody?.message || errBody?.error || "";
      statusCode = String(errBody?.statusCode || "");
    } catch {
      // Response error bukan JSON
    }

    const lowerDetail = detail.toLowerCase();
    if (
      res.status === 401 ||
      res.status === 403 ||
      statusCode === "403" ||
      lowerDetail.includes("row-level security") ||
      lowerDetail.includes("unauthorized")
    ) {
      throw createUploadError(
        `Izin unggah ke bucket "${SUPABASE_EVIDENCE_BUCKET}" ditolak (RLS/policy). Pastikan policy INSERT Supabase Storage aktif atau gunakan tab URL Manual.`,
      );
    }
    if (res.status === 404 || lowerDetail.includes("bucket")) {
      throw createUploadError(
        `Bucket Supabase "${SUPABASE_EVIDENCE_BUCKET}" tidak ditemukan. Periksa VITE_SUPABASE_EVIDENCE_BUCKET.`,
      );
    }
    if (res.status === 413) {
      throw createUploadError(
        "Ukuran gambar ditolak oleh batas unggah Supabase Storage.",
      );
    }

    throw createUploadError(
      detail
        ? `Gagal mengunggah gambar ke Supabase: ${detail}`
        : `Gagal mengunggah gambar ke Supabase (HTTP ${res.status}).`,
    );
  }

  return `${SUPABASE_URL}/storage/v1/object/public/${encodedBucket}/${encodedPath}`;
};

export default function AdminNewsFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const contentRef = useRef(null);
  const coverInputRef = useRef(null);
  const syncedSlugRef = useRef(null);
  const isDirtyRef = useRef(false);

  const fromState = location.state?.article || null;
  const initialReceiptIds = Array.isArray(fromState?.linked_receipts)
    ? fromState.linked_receipts.map((r) => r.id).filter(Boolean)
    : Array.isArray(fromState?.receipt_ids)
      ? fromState.receipt_ids
      : [];

  const [form, setForm] = useState({
    fiscal_year: fromState?.fiscal_year || 2026,
    title: fromState?.title || "",
    summary: fromState?.summary || "",
    content: fromState?.content || "",
    cover_image_url: fromState?.cover_image_url || "",
    status: fromState?.status || "DRAFT",
    receipt_ids: initialReceiptIds,
  });

  // State upload sampul ke Supabase Storage
  const [coverMode, setCoverMode] = useState("upload"); // 'upload' | 'url'
  const [coverFile, setCoverFile] = useState(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState("");
  const [uploadedCover, setUploadedCover] = useState(null); // { file, url } | null
  const [coverDragActive, setCoverDragActive] = useState(false);
  const [coverError, setCoverError] = useState("");

  const [submitStage, setSubmitStage] = useState("idle"); // 'idle' | 'uploading' | 'saving'
  const [errorMsg, setErrorMsg] = useState("");
  const [imgLoadError, setImgLoadError] = useState(false);

  // State picker Nota Kas
  const [receiptSearch, setReceiptSearch] = useState("");
  const [receiptFilter, setReceiptFilter] = useState("all"); // 'all' | 'selected'

  // Buat & bersihkan object URL untuk pratinjau file lokal
  useEffect(() => {
    if (!coverFile) {
      setLocalPreviewUrl("");
      return;
    }
    const objectUrl = URL.createObjectURL(coverFile);
    setLocalPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [coverFile]);

  const coverTrimmed = form.cover_image_url.trim();
  const coverIsHttps = Boolean(coverTrimmed) && isValidHttpsUrl(coverTrimmed);
  const activePreviewUrl =
    localPreviewUrl || (coverIsHttps ? coverTrimmed : "");
  const isCoverAlreadyUploaded = Boolean(
    coverFile && uploadedCover?.file === coverFile && uploadedCover?.url,
  );

  // Reset status error gambar saat sumber pratinjau berubah
  useEffect(() => {
    setImgLoadError(false);
  }, [activePreviewUrl]);

  // Fallback jika refresh halaman edit berita (celah API Contract #3)
  const fallbackQuery = useQuery({
    queryKey: ["news-edit-fallback", fromState?.slug],
    queryFn: () => newsService.getNewsDetail(fromState.slug),
    enabled: isEdit && Boolean(fromState?.slug) && !fromState?.content,
    retry: false,
  });

  // Sinkronkan data fallback sekali saja dan jangan timpa jika user sudah mulai mengetik
  useEffect(() => {
    const a = fallbackQuery.data;
    const slugKey = fromState?.slug || a?.slug;
    if (!a || !slugKey) return;
    if (syncedSlugRef.current === slugKey || isDirtyRef.current) return;

    syncedSlugRef.current = slugKey;
    setForm({
      fiscal_year: a.fiscal_year || 2026,
      title: a.title || "",
      summary: a.summary || "",
      content: a.content || "",
      cover_image_url: a.cover_image_url || "",
      status: a.status || "PUBLISHED",
      receipt_ids: Array.isArray(a.linked_receipts)
        ? a.linked_receipts.map((r) => r.id).filter(Boolean)
        : [],
    });
  }, [fallbackQuery.data, fromState?.slug]);

  const ownReceiptsQuery = useQuery({
    queryKey: ["admin-news-receipt-picker"],
    queryFn: () =>
      receiptService.listAdminReceipts({ status: "PUBLISHED", limit: 50 }),
  });

  const ownReceipts = ownReceiptsQuery.data?.data || [];

  // Kumpulkan metadata Nota Kas dari list + linked_receipts agar chip terpilih tetap informatif
  const receiptMetaMap = useMemo(() => {
    const map = new Map();
    const register = (arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((r) => {
        if (r?.id) map.set(r.id, r);
      });
    };
    register(fromState?.linked_receipts);
    register(fallbackQuery.data?.linked_receipts);
    register(ownReceipts);
    return map;
  }, [
    fromState?.linked_receipts,
    fallbackQuery.data?.linked_receipts,
    ownReceipts,
  ]);

  const filteredReceipts = useMemo(() => {
    const q = receiptSearch.trim().toLowerCase();
    return ownReceipts.filter((r) => {
      if (receiptFilter === "selected" && !form.receipt_ids.includes(r.id)) {
        return false;
      }
      if (!q) return true;
      return [r.sp2d_number, r.title, r.opd_name, r.vendor_name]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [ownReceipts, receiptSearch, receiptFilter, form.receipt_ids]);

  const updateField = (key, value) => {
    isDirtyRef.current = true;
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errorMsg) setErrorMsg("");
  };

  const handleManualUrlChange = (value) => {
    // Jika user mengetik URL manual, lepas file lokal agar tidak membingungkan sumber sampul
    if (coverFile) {
      setCoverFile(null);
      setUploadedCover(null);
    }
    setCoverError("");
    updateField("cover_image_url", value);
  };

  const validateAndSetCoverFile = (selected) => {
    if (saveMutation.isPending) return;
    setCoverError("");
    setErrorMsg("");
    if (!selected) return;

    const meta = resolveImageMeta(selected);
    if (!meta) {
      setCoverError(
        "Format file tidak didukung. Pilih gambar JPG, PNG, WebP, atau GIF.",
      );
      return;
    }
    if (selected.size === 0) {
      setCoverError("Berkas gambar kosong.");
      return;
    }
    if (selected.size > MAX_COVER_BYTES) {
      setCoverError("Ukuran gambar melebihi batas maksimal 5 MB.");
      return;
    }

    isDirtyRef.current = true;
    setCoverMode("upload");
    setUploadedCover(null);
    setCoverFile(selected);
  };

  const handleCoverInputChange = (e) => {
    const selected = e.target.files?.[0];
    e.target.value = "";
    validateAndSetCoverFile(selected);
  };

  const handleCoverDragOver = (e) => {
    e.preventDefault();
    if (!saveMutation.isPending && !coverDragActive) {
      setCoverDragActive(true);
    }
  };

  const handleCoverDragLeave = (e) => {
    if (e.currentTarget.contains(e.relatedTarget)) return;
    setCoverDragActive(false);
  };

  const handleCoverDrop = (e) => {
    e.preventDefault();
    setCoverDragActive(false);
    if (saveMutation.isPending) return;
    validateAndSetCoverFile(e.dataTransfer.files?.[0]);
  };

  const handleCancelNewFile = () => {
    if (saveMutation.isPending) return;
    setCoverFile(null);
    setUploadedCover(null);
    setCoverError("");
    if (errorMsg) setErrorMsg("");
  };

  const handleRemoveCover = () => {
    if (saveMutation.isPending) return;
    isDirtyRef.current = true;
    setCoverFile(null);
    setUploadedCover(null);
    setCoverError("");
    updateField("cover_image_url", "");
  };

  const toggleReceipt = (rid) => {
    isDirtyRef.current = true;
    setForm((prev) => ({
      ...prev,
      receipt_ids: prev.receipt_ids.includes(rid)
        ? prev.receipt_ids.filter((x) => x !== rid)
        : [...prev.receipt_ids, rid],
    }));
  };

  const insertHtmlSnippet = (type) => {
    const el = contentRef.current;
    if (!el) return;

    const start = el.selectionStart ?? form.content.length;
    const end = el.selectionEnd ?? form.content.length;
    const selected = form.content.slice(start, end);

    let snippet = "";
    switch (type) {
      case "p":
        snippet = `<p>${selected || "Paragraf baru..."}</p>\n`;
        break;
      case "h2":
        snippet = `<h2>${selected || "Subjudul Bagian"}</h2>\n`;
        break;
      case "strong":
        snippet = `<strong>${selected || "teks tebal"}</strong>`;
        break;
      case "em":
        snippet = `<em>${selected || "teks miring"}</em>`;
        break;
      case "ul": {
        if (selected.trim()) {
          const items = selected
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
            .map((line) => `  <li>${line}</li>`)
            .join("\n");
          snippet = `<ul>\n${items}\n</ul>\n`;
        } else {
          snippet = `<ul>\n  <li>Poin pertama</li>\n  <li>Poin kedua</li>\n</ul>\n`;
        }
        break;
      }
      case "blockquote":
        snippet = `<blockquote>${selected || "Kutipan atau catatan resmi..."}</blockquote>\n`;
        break;
      default:
        return;
    }

    const nextValue =
      form.content.slice(0, start) + snippet + form.content.slice(end);
    updateField("content", nextValue);

    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + snippet.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const saveMutation = useMutation({
    mutationFn: async (basePayload) => {
      let finalCoverUrl = basePayload.cover_image_url;

      if (coverFile) {
        if (uploadedCover?.file === coverFile && uploadedCover?.url) {
          finalCoverUrl = uploadedCover.url;
        } else {
          setSubmitStage("uploading");
          finalCoverUrl = await uploadCoverToSupabase({
            file: coverFile,
            fiscalYear: basePayload.fiscal_year,
            title: basePayload.title,
          });
          setUploadedCover({ file: coverFile, url: finalCoverUrl });
        }
      }

      setSubmitStage("saving");
      const finalPayload = {
        ...basePayload,
        cover_image_url: finalCoverUrl,
      };

      if (isEdit) return newsService.updateAdminNews(id, finalPayload);
      return newsService.createAdminNews(finalPayload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        predicate: (q) =>
          String(q.queryKey?.[0] ?? "")
            .toLowerCase()
            .includes("news"),
      });
      navigate("/admin/berita");
    },
    onError: (err) => {
      if (err?.isCoverUploadError) {
        setCoverError(err.message);
        setErrorMsg(err.message);
      } else {
        setErrorMsg(extractApiError(err).display);
      }
    },
    onSettled: () => setSubmitStage("idle"),
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    setErrorMsg("");
    setCoverError("");

    const basePayload = {
      fiscal_year: Number(form.fiscal_year),
      title: form.title.trim(),
      summary: form.summary.trim(),
      content: form.content.trim(),
      cover_image_url: form.cover_image_url.trim(),
      status: form.status,
      receipt_ids: form.receipt_ids,
    };

    if (!basePayload.title) {
      setErrorMsg("Judul berita wajib diisi.");
      return;
    }
    if (!basePayload.summary) {
      setErrorMsg("Ringkasan singkat wajib diisi.");
      return;
    }
    if (!basePayload.content) {
      setErrorMsg("Isi artikel wajib diisi.");
      return;
    }
    if (
      !coverFile &&
      basePayload.cover_image_url &&
      !isValidHttpsUrl(basePayload.cover_image_url)
    ) {
      setErrorMsg(
        "URL gambar sampul harus berupa tautan valid diawali dengan https://.",
      );
      return;
    }
    if (coverFile && !isCoverAlreadyUploaded && !isSupabaseConfigured) {
      const msg =
        "Konfigurasi Supabase belum lengkap (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). Isi .env atau gunakan tab URL Manual.";
      setCoverError(msg);
      setErrorMsg(msg);
      return;
    }

    saveMutation.mutate(basePayload);
  };

  const plainContentText = useMemo(
    () => stripHtmlToText(form.content),
    [form.content],
  );
  const wordCount = plainContentText
    ? plainContentText.split(/\s+/).filter(Boolean).length
    : 0;
  const readingMinutes =
    wordCount > 0 ? Math.max(1, Math.ceil(wordCount / 200)) : 0;
  const slugPreview = slugifyPreview(form.title);
  const statusInfo = STATUS_META[form.status] || STATUS_META.DRAFT;
  const submitLabel =
    submitStage === "uploading"
      ? "Mengunggah sampul..."
      : submitStage === "saving"
        ? "Menyimpan berita..."
        : isEdit
          ? "Simpan Perubahan"
          : "Simpan Berita";

  return (
    <div className="space-y-6 pb-8">
      {/* Back Link */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/admin/berita"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary hover:text-navy transition"
        >
          <ArrowLeft className="w-4 h-4" /> Kembali ke Manajemen Berita
        </Link>
        {isEdit && id && (
          <span className="text-[11px] font-mono text-ink-muted">
            ID: {shortenId(id)}
          </span>
        )}
      </div>

      {/* Editorial Navy Header */}
      <header className="relative overflow-hidden rounded-[6px] bg-navy text-ink-inverse border-b-4 border-b-gold shadow-sm">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #FAF8F4 1px, transparent 1px), linear-gradient(to bottom, #FAF8F4 1px, transparent 1px)",
            backgroundSize: "32px 32px",
          }}
        />
        <div className="relative px-6 py-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[#F3D58D]">
                <Newspaper className="w-3 h-3" />
                {isEdit ? "Mode Sunting" : "Artikel Baru"}
              </span>
              <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/75 font-mono">
                TA {form.fiscal_year}
              </span>
              <Badge
                variant={statusInfo.variant}
                className="font-mono text-[10.5px]"
              >
                {statusInfo.label}
              </Badge>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {isEdit ? "Edit Berita Anggaran" : "Tulis Berita Anggaran Baru"}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/80 font-mono">
              <span>{wordCount} kata</span>
              <span>
                {readingMinutes > 0
                  ? `~${readingMinutes} mnt baca`
                  : "Belum ada isi"}
              </span>
              <span>{form.receipt_ids.length} nota tertaut</span>
            </div>
          </div>

          <Button
            type="button"
            variant="subtle"
            size="sm"
            onClick={() => navigate("/admin/berita")}
            disabled={saveMutation.isPending}
            className="bg-white/10 border-white/25 text-white hover:bg-white/20 shrink-0 self-start sm:self-end"
          >
            Batal
          </Button>
        </div>
      </header>

      {/* Warning jika refresh halaman edit tanpa state (celah API Contract #3) */}
      {isEdit && !fromState && (
        <div
          role="alert"
          className="p-4 rounded-[6px] border border-amber-300 bg-amber-50/80 flex items-start gap-3 text-xs text-ink-primary"
        >
          <AlertTriangle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
          <div className="space-y-1 leading-relaxed">
            <p className="font-semibold text-amber-900">
              Data draf awal tidak termuat otomatis setelah refresh
            </p>
            <p className="text-amber-900/85">
              API contract belum menyediakan{" "}
              <code className="font-mono bg-white/80 px-1 py-0.5 rounded-[2px] border border-amber-200">
                GET /api/v1/admin/news/:id
              </code>
              . Untuk menghindari menimpa isi berita lama secara tidak sengaja,
              buka editor melalui tombol <strong>Edit</strong> dari halaman{" "}
              <Link
                to="/admin/berita"
                className="underline font-semibold text-navy"
              >
                Manajemen Berita
              </Link>
              .
            </p>
          </div>
        </div>
      )}

      {/* Fallback query status */}
      {fallbackQuery.isLoading && (
        <div className="bg-pure-white border border-hairline rounded-[6px] p-5 space-y-2">
          <p className="text-xs font-medium text-ink-secondary inline-flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-navy" />
            Memuat isi lengkap artikel dari server...
          </p>
          <EditorialSkeleton rows={3} />
        </div>
      )}
      {fallbackQuery.isError && (
        <ErrorState
          error={fallbackQuery.error}
          onRetry={fallbackQuery.refetch}
        />
      )}

      {/* Main Workbench Form (8 : 4) */}
      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
      >
        {/* Left Column: Editor Canvas */}
        <div className="lg:col-span-8 space-y-5">
          <section className="bg-pure-white border border-hairline rounded-[6px] p-5 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
            <div className="border-b border-hairline pb-3">
              <h2 className="text-base font-bold text-ink-primary">
                Konten Editorial
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Tulis judul informatif, ringkasan padat, dan isi artikel
                berbasis data anggaran.
              </p>
            </div>

            <div className="space-y-1.5">
              <Input
                label="Judul Berita"
                required
                placeholder="Contoh: Evaluasi Realisasi Belanja Infrastruktur Triwulan IV"
                value={form.title}
                onChange={(e) => updateField("title", e.target.value)}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-ink-muted">
                <span className="truncate">
                  {slugPreview
                    ? `Pratinjau slug: /berita/${slugPreview}`
                    : "Slug URL dibentuk otomatis dari judul"}
                </span>
                <span className="shrink-0">{form.title.length} karakter</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <Textarea
                label="Ringkasan Singkat"
                required
                rows={3}
                placeholder="Satu hingga dua kalimat inti temuan atau kabar anggaran untuk ditampilkan pada kartu berita..."
                value={form.summary}
                onChange={(e) => updateField("summary", e.target.value)}
              />
              <div className="flex items-center justify-between text-[11px] font-mono text-ink-muted">
                <span>Ideal 100–220 karakter agar rapi di kartu publik</span>
                <span>{form.summary.trim().length} karakter</span>
              </div>
            </div>

            {/* HTML Content Editor with Safe Formatting Helper */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="news-content-editor"
                  className="block text-xs font-semibold uppercase tracking-[0.04em] text-ink-secondary"
                >
                  Isi Artikel (HTML aman / teks){" "}
                  <span className="text-anomaly-high">*</span>
                </label>
                <span className="text-[11px] font-mono text-ink-muted inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {wordCount} kata · ~{readingMinutes} mnt baca
                </span>
              </div>

              <div className="border border-border-strong rounded-[4px] overflow-hidden focus-within:border-navy transition-colors">
                <div className="px-2.5 py-2 bg-surface-subtle/70 border-b border-hairline flex flex-wrap items-center gap-1">
                  {[
                    { key: "p", label: "Paragraf", icon: Pilcrow },
                    { key: "h2", label: "Subjudul", icon: Heading2 },
                    { key: "strong", label: "Tebal", icon: Bold },
                    { key: "em", label: "Miring", icon: Italic },
                    { key: "ul", label: "Daftar", icon: List },
                    { key: "blockquote", label: "Kutipan", icon: Quote },
                  ].map(({ key, label, icon: Icon }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => insertHtmlSnippet(key)}
                      title={`Sisipkan <${key}>`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-[3px] text-[11px] font-medium text-ink-secondary hover:text-navy hover:bg-pure-white border border-transparent hover:border-hairline transition cursor-pointer"
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{label}</span>
                    </button>
                  ))}
                </div>

                <textarea
                  id="news-content-editor"
                  ref={contentRef}
                  required
                  rows={12}
                  value={form.content}
                  onChange={(e) => updateField("content", e.target.value)}
                  placeholder="Tulis isi berita di sini. Anda dapat menggunakan teks biasa atau tag HTML dasar seperti <p>, <h2>, <strong>, <ul>, dan <blockquote>."
                  className="w-full p-4 bg-pure-white text-sm leading-relaxed text-ink-primary placeholder:text-ink-muted focus:outline-none resize-y font-sans"
                />
              </div>

              <p className="text-[11px] text-ink-muted">
                Konten akan disanitasi dengan{" "}
                <span className="font-mono font-semibold text-ink-secondary">
                  DOMPurify
                </span>{" "}
                saat dirender di portal publik.
              </p>
            </div>
          </section>

          {/* Linked Receipts Picker */}
          <section className="bg-pure-white border border-hairline rounded-[6px] p-5 sm:p-6 space-y-4 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-3">
              <div>
                <h2 className="text-base font-bold text-ink-primary flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-gold" />
                  Tautkan Nota Kas Wilayah
                  <Badge variant="navy" className="font-mono tabular-nums">
                    {form.receipt_ids.length} dipilih
                  </Badge>
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Pilih Nota Kas berstatus PUBLISHED sebagai bukti pendukung
                  berita.
                </p>
              </div>
              {form.receipt_ids.length > 0 && (
                <button
                  type="button"
                  onClick={() => updateField("receipt_ids", [])}
                  className="text-xs font-semibold text-anomaly-high hover:underline cursor-pointer"
                >
                  Kosongkan Pilihan
                </button>
              )}
            </div>

            {/* Selected chips */}
            {form.receipt_ids.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {form.receipt_ids.map((rid) => {
                  const meta = receiptMetaMap.get(rid);
                  return (
                    <span
                      key={rid}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-navy/5 border border-navy/15 text-xs text-navy"
                    >
                      <ReceiptText className="w-3 h-3 shrink-0" />
                      <span className="font-mono font-semibold text-[11px]">
                        {meta?.sp2d_number || shortenId(rid)}
                      </span>
                      {meta?.title && (
                        <span className="max-w-[160px] truncate text-ink-secondary">
                          · {meta.title}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleReceipt(rid)}
                        aria-label={`Lepas tautan ${meta?.sp2d_number || rid}`}
                        className="text-ink-muted hover:text-anomaly-high cursor-pointer ml-0.5"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Picker toolbar */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={receiptSearch}
                  onChange={(e) => setReceiptSearch(e.target.value)}
                  placeholder="Cari nomor SP2D, judul nota, atau OPD..."
                  className="w-full h-10 pl-9 pr-8 bg-pure-white border border-border-strong rounded-[3px] text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none focus:border-navy"
                />
                {receiptSearch && (
                  <button
                    type="button"
                    onClick={() => setReceiptSearch("")}
                    aria-label="Hapus pencarian nota"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="inline-flex h-10 p-0.5 rounded-[4px] bg-surface-subtle border border-hairline shrink-0">
                <button
                  type="button"
                  onClick={() => setReceiptFilter("all")}
                  className={`px-3 text-xs font-semibold rounded-[3px] transition cursor-pointer ${
                    receiptFilter === "all"
                      ? "bg-navy text-white"
                      : "text-ink-muted hover:text-ink-primary"
                  }`}
                >
                  Semua ({ownReceipts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptFilter("selected")}
                  className={`px-3 text-xs font-semibold rounded-[3px] transition cursor-pointer ${
                    receiptFilter === "selected"
                      ? "bg-navy text-white"
                      : "text-ink-muted hover:text-ink-primary"
                  }`}
                >
                  Dipilih ({form.receipt_ids.length})
                </button>
              </div>
            </div>

            {ownReceiptsQuery.isLoading && <EditorialSkeleton rows={3} />}
            {ownReceiptsQuery.isError && (
              <ErrorState
                error={ownReceiptsQuery.error}
                onRetry={ownReceiptsQuery.refetch}
              />
            )}
            {!ownReceiptsQuery.isLoading &&
              !ownReceiptsQuery.isError &&
              ownReceipts.length === 0 && (
                <p className="text-xs text-ink-muted py-6 text-center rounded-[4px] border border-dashed border-hairline bg-surface-subtle/50">
                  Belum ada Nota Kas berstatus PUBLISHED untuk ditautkan.
                </p>
              )}
            {!ownReceiptsQuery.isLoading &&
              !ownReceiptsQuery.isError &&
              ownReceipts.length > 0 && (
                <div className="max-h-72 overflow-y-auto border border-hairline rounded-[4px] divide-y divide-hairline">
                  {filteredReceipts.length === 0 ? (
                    <p className="text-xs text-ink-muted py-8 text-center">
                      Tidak ada Nota Kas yang cocok dengan filter saat ini.
                    </p>
                  ) : (
                    filteredReceipts.map((r) => {
                      const checked = form.receipt_ids.includes(r.id);
                      const hasTotal =
                        r.total_amount != null &&
                        Number.isFinite(Number(r.total_amount));

                      return (
                        <label
                          key={r.id}
                          className={`flex items-start gap-3 p-3 text-xs cursor-pointer transition-colors ${
                            checked
                              ? "bg-navy/[0.04]"
                              : "hover:bg-surface-subtle/60"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleReceipt(r.id)}
                            className="accent-navy mt-0.5 shrink-0"
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono font-semibold text-navy">
                                {r.sp2d_number || shortenId(r.id)}
                              </span>
                              {hasTotal && (
                                <span className="font-mono tabular-nums font-semibold text-ink-primary">
                                  {formatRupiahCompact(r.total_amount)}
                                </span>
                              )}
                            </div>
                            <p className="font-medium text-ink-primary truncate">
                              {r.title}
                            </p>
                            {(r.opd_name || r.vendor_name) && (
                              <p className="text-[11px] text-ink-muted truncate">
                                {[r.opd_name, r.vendor_name]
                                  .filter(Boolean)
                                  .join(" → ")}
                              </p>
                            )}
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              )}
          </section>
        </div>

        {/* Right Column: Publish Settings, Cover Upload & Live Card */}
        <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-6">
          {/* Publish Panel */}
          <section className="bg-pure-white border border-hairline border-t-4 border-t-navy rounded-[6px] p-5 space-y-4 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
            <h2 className="text-sm font-bold text-ink-primary">
              Pengaturan Publikasi
            </h2>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="news-fiscal-year"
                  className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
                >
                  Tahun Anggaran
                </label>
                <select
                  id="news-fiscal-year"
                  value={form.fiscal_year}
                  disabled={saveMutation.isPending}
                  onChange={(e) => updateField("fiscal_year", e.target.value)}
                  className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm font-mono text-ink-primary focus:outline-none focus:border-navy disabled:opacity-60"
                >
                  {FISCAL_YEARS.map((y) => (
                    <option key={y} value={y}>
                      TA {y}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="news-status"
                  className="block text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted mb-1"
                >
                  Status Publikasi
                </label>
                <select
                  id="news-status"
                  value={form.status}
                  disabled={saveMutation.isPending}
                  onChange={(e) => updateField("status", e.target.value)}
                  className="w-full h-10 bg-pure-white border border-border-strong rounded-[3px] px-3 text-sm font-semibold text-ink-primary focus:outline-none focus:border-navy disabled:opacity-60"
                >
                  <option value="DRAFT">DRAFT</option>
                  <option value="PUBLISHED">PUBLISHED</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
                <p className="text-[11px] text-ink-muted mt-1.5 leading-relaxed">
                  {statusInfo.desc}
                </p>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 px-3 py-2.5 rounded-[4px] border border-anomaly-high/30 bg-rose-50 text-xs text-anomaly-high"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-hairline">
              <Button
                type="submit"
                disabled={saveMutation.isPending}
                className="w-full justify-center"
              >
                {saveMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {submitLabel}
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    {submitLabel}
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="subtle"
                disabled={saveMutation.isPending}
                onClick={() => navigate("/admin/berita")}
                className="w-full justify-center"
              >
                Batal
              </Button>
            </div>
          </section>

          {/* Cover Image Panel (Supabase Storage Upload + Manual URL) */}
          <section className="bg-pure-white border border-hairline rounded-[6px] p-5 space-y-3.5 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-ink-primary flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-gold" />
                Gambar Sampul
              </h2>
              {(coverFile || coverTrimmed) && (
                <button
                  type="button"
                  disabled={saveMutation.isPending}
                  onClick={handleRemoveCover}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted hover:text-anomaly-high cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3 h-3" /> Hapus
                </button>
              )}
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 p-0.5 rounded-[4px] bg-surface-subtle border border-hairline">
              <button
                type="button"
                onClick={() => setCoverMode("upload")}
                className={`py-1.5 px-2 text-[11px] font-semibold rounded-[3px] transition cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                  coverMode === "upload"
                    ? "bg-navy text-white"
                    : "text-ink-muted hover:text-ink-primary"
                }`}
              >
                <UploadCloud className="w-3.5 h-3.5" />
                Unggah File
                {coverFile && (
                  <span className="w-1.5 h-1.5 rounded-full bg-gold shrink-0" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setCoverMode("url")}
                className={`py-1.5 px-2 text-[11px] font-semibold rounded-[3px] transition cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                  coverMode === "url"
                    ? "bg-navy text-white"
                    : "text-ink-muted hover:text-ink-primary"
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                URL Manual
              </button>
            </div>

            <input
              ref={coverInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={handleCoverInputChange}
            />

            {coverMode === "upload" ? (
              <div className="space-y-2.5">
                {!isSupabaseConfigured && (
                  <div className="px-3 py-2 rounded-[4px] border border-amber-300 bg-amber-50 text-[11px] text-amber-900 leading-relaxed">
                    Env <code className="font-mono">VITE_SUPABASE_URL</code>{" "}
                    atau{" "}
                    <code className="font-mono">VITE_SUPABASE_ANON_KEY</code>{" "}
                    belum diisi. Lengkapi{" "}
                    <code className="font-mono">.env</code> untuk unggah
                    langsung ke Supabase, atau gunakan tab{" "}
                    <strong>URL Manual</strong>.
                  </div>
                )}

                <div
                  onDragOver={handleCoverDragOver}
                  onDragLeave={handleCoverDragLeave}
                  onDrop={handleCoverDrop}
                  className={`rounded-[4px] border-2 border-dashed p-4 text-center transition-colors ${
                    coverDragActive
                      ? "border-navy bg-navy/5"
                      : coverFile
                        ? isCoverAlreadyUploaded
                          ? "border-spent/50 bg-emerald-50/40"
                          : "border-gold/60 bg-gold-soft/20"
                        : "border-border-strong bg-surface-subtle/40 hover:border-navy/40"
                  }`}
                >
                  {coverFile ? (
                    <div className="space-y-2 text-left">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p
                            className="text-xs font-bold text-ink-primary truncate"
                            title={coverFile.name}
                          >
                            {coverFile.name}
                          </p>
                          <p className="text-[11px] font-mono text-ink-muted mt-0.5">
                            {formatFileSize(coverFile.size)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={saveMutation.isPending}
                          onClick={handleCancelNewFile}
                          aria-label="Batalkan file baru"
                          title="Batalkan file baru"
                          className="text-ink-muted hover:text-anomaly-high cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {isCoverAlreadyUploaded ? (
                        <p className="text-[11px] text-spent font-medium inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Terunggah ke Supabase (siap dikirim ulang).
                        </p>
                      ) : (
                        <p className="text-[11px] text-[#8C6418]">
                          Otomatis diunggah ke{" "}
                          <span className="font-mono font-semibold">
                            {SUPABASE_EVIDENCE_BUCKET}
                          </span>{" "}
                          saat berita disimpan.
                        </p>
                      )}

                      <Button
                        type="button"
                        variant="subtle"
                        size="sm"
                        disabled={saveMutation.isPending}
                        onClick={() => coverInputRef.current?.click()}
                        className="w-full justify-center"
                      >
                        Ganti Gambar
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-1.5 py-1">
                      <UploadCloud className="w-6 h-6 text-navy mx-auto" />
                      <p className="text-xs font-semibold text-ink-primary">
                        {coverTrimmed
                          ? "Seret gambar baru untuk mengganti sampul"
                          : "Seret & lepas gambar sampul di sini"}
                      </p>
                      <p className="text-[10.5px] text-ink-muted">
                        JPG, PNG, WebP, atau GIF · maks. 5 MB
                      </p>
                      <Button
                        type="button"
                        variant="subtle"
                        size="sm"
                        disabled={saveMutation.isPending}
                        onClick={() => coverInputRef.current?.click()}
                        className="mt-1"
                      >
                        Pilih dari Komputer
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Input
                  label="URL Gambar (https://, opsional)"
                  type="url"
                  disabled={saveMutation.isPending}
                  placeholder="https://.../cover.webp"
                  value={form.cover_image_url}
                  onChange={(e) => handleManualUrlChange(e.target.value)}
                />
                {coverTrimmed && !coverIsHttps && (
                  <p className="text-[11px] text-anomaly-high inline-flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    Gunakan tautan valid diawali https://
                  </p>
                )}
              </div>
            )}

            {coverError && (
              <p className="text-[11px] text-anomaly-high flex items-start gap-1.5 bg-rose-50 border border-anomaly-high/25 px-2.5 py-2 rounded-[3px]">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{coverError}</span>
              </p>
            )}

            {/* Preview Box */}
            <div className="aspect-video w-full rounded-[4px] overflow-hidden border border-hairline bg-surface-subtle/70 flex items-center justify-center relative">
              {activePreviewUrl && !imgLoadError ? (
                <>
                  <img
                    src={activePreviewUrl}
                    alt="Pratinjau sampul berita"
                    onError={() => setImgLoadError(true)}
                    className="w-full h-full object-cover"
                  />
                  {localPreviewUrl && (
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-[3px] bg-navy/85 text-[#F3D58D] text-[10px] font-mono font-semibold">
                      {isCoverAlreadyUploaded ? "TERUNGGAH" : "BELUM DIUNGGAH"}
                    </span>
                  )}
                </>
              ) : (
                <div className="text-center px-4 space-y-1">
                  <ImageIcon className="w-6 h-6 text-ink-muted/70 mx-auto" />
                  <p className="text-[11px] text-ink-muted">
                    {imgLoadError
                      ? "Gambar gagal dimuat dari sumber tersebut."
                      : "Pratinjau sampul 16:9 akan tampil di sini."}
                  </p>
                </div>
              )}
            </div>

            {(isCoverAlreadyUploaded
              ? uploadedCover?.url
              : !localPreviewUrl && coverIsHttps
                ? coverTrimmed
                : "") && (
              <a
                href={isCoverAlreadyUploaded ? uploadedCover.url : coverTrimmed}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-navy hover:underline"
              >
                Buka tautan gambar tersimpan{" "}
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </section>

          {/* Mini Public Card Preview */}
          <section className="bg-surface-subtle/70 border border-hairline rounded-[6px] p-4 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.07em] text-ink-muted flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-navy" />
              Pratinjau Kartu Publik
            </p>
            <article className="bg-pure-white border border-hairline rounded-[4px] overflow-hidden">
              <div className="h-28 bg-navy/5 flex items-center justify-center overflow-hidden">
                {activePreviewUrl && !imgLoadError ? (
                  <img
                    src={activePreviewUrl}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Newspaper className="w-7 h-7 text-navy/30" />
                )}
              </div>
              <div className="p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                  <span className="text-gold font-semibold">
                    TA {form.fiscal_year}
                  </span>
                  <span className="text-ink-muted">
                    {readingMinutes > 0 ? `${readingMinutes} mnt baca` : "—"}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-ink-primary line-clamp-2">
                  {form.title.trim() || "Judul berita Anda akan muncul di sini"}
                </h3>
                <p className="text-xs text-ink-secondary line-clamp-2 leading-relaxed">
                  {form.summary.trim() ||
                    plainContentText ||
                    "Ringkasan singkat artikel ditampilkan sebagai pengantar bagi warga."}
                </p>
                {form.receipt_ids.length > 0 && (
                  <div className="pt-2 border-t border-hairline text-[10.5px] font-mono text-spent inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    {form.receipt_ids.length} Nota Kas terlampir
                  </div>
                )}
              </div>
            </article>
          </section>
        </aside>
      </form>
    </div>
  );
}
