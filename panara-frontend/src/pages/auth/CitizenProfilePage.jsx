import React, { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { LogOut, CheckCircle2, Camera, Upload, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { userService } from "@/services/user.service";
import { extractApiError } from "@/lib/utils";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { SessionsPanel } from "@/components/admin/SessionsPanel";

const ALLOWED_TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2 MB

const getInitials = (name) => {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "W";
  return parts
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join("");
};

async function uploadAvatarToSupabase(file, userId) {
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || "").replace(
    /\/+$/,
    "",
  );
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || "";
  const bucket =
    import.meta.env.VITE_SUPABASE_AVATAR_BUCKET || "PANARA-public-evidence";

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      "Konfigurasi Supabase frontend belum lengkap (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).",
    );
  }

  const ext = ALLOWED_TYPES[file.type] || "jpg";
  const safeUserId = String(userId || "user").replace(/[^a-zA-Z0-9_-]/g, "");
  const uniqueId =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const encodedBucket = encodeURIComponent(bucket);
  const objectPath = `avatars/${safeUserId}/${uniqueId}.${ext}`;

  const res = await fetch(
    `${supabaseUrl}/storage/v1/object/${encodedBucket}/${objectPath}`,
    {
      method: "POST",
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
        "Content-Type": file.type,
        "x-upsert": "false",
      },
      body: file,
    },
  );

  if (!res.ok) {
    const errBody = await res.json().catch(() => null);
    throw new Error(
      errBody?.message ||
        errBody?.error ||
        "Gagal mengunggah foto ke Supabase Storage.",
    );
  }

  return `${supabaseUrl}/storage/v1/object/public/${encodedBucket}/${objectPath}`;
}

export default function CitizenProfilePage() {
  const { profile, setProfile, logout } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [fullName, setFullName] = useState(profile?.full_name || "");
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || "");
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  const [fileError, setFileError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");
  const [submitStep, setSubmitStep] = useState("idle"); // "idle" | "uploading" | "saving"

  useEffect(() => {
    setFullName(profile?.full_name || "");
    setAvatarUrl(profile?.avatar_url || "");
  }, [profile?.full_name, profile?.avatar_url]);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl("");
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  const displayedAvatar = previewUrl || avatarUrl;

  useEffect(() => {
    setAvatarLoadError(false);
  }, [displayedAvatar]);

  const updateMutation = useMutation({
    mutationFn: async () => {
      let finalAvatarUrl = avatarUrl.trim();

      if (selectedFile) {
        setSubmitStep("uploading");
        const uploadedUrl = await uploadAvatarToSupabase(
          selectedFile,
          profile?.id,
        );
        finalAvatarUrl = uploadedUrl;
        setAvatarUrl(uploadedUrl);
        setSelectedFile(null);
      }

      setSubmitStep("saving");
      return userService.updateCurrentUser({
        full_name: fullName.trim(),
        ...(finalAvatarUrl ? { avatar_url: finalAvatarUrl } : {}),
      });
    },
    onSuccess: (updated) => {
      setProfile(updated);
      setSelectedFile(null);
      setFileError("");
      setSavedMsg("Profil berhasil diperbarui.");
    },
    onSettled: () => {
      setSubmitStep("idle");
    },
  });

  const handlePickFile = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setSavedMsg("");
    updateMutation.reset();

    if (!ALLOWED_TYPES[file.type]) {
      setFileError("Format foto harus JPG, PNG, atau WebP.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setFileError("Ukuran foto maksimal 2 MB.");
      return;
    }

    setFileError("");
    setSelectedFile(file);
  };

  const handleCancelFile = () => {
    setSelectedFile(null);
    setFileError("");
  };

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  const errorObj = updateMutation.error;
  const errorMessage = errorObj
    ? errorObj.response
      ? extractApiError(errorObj).display
      : errorObj.message || extractApiError(errorObj).display
    : "";

  const submitLabel =
    submitStep === "uploading"
      ? "Mengunggah foto..."
      : submitStep === "saving"
        ? "Menyimpan..."
        : "Simpan Perubahan";

  return (
    <div className="max-w-3xl mx-auto px-6 py-10 space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <h1 className="text-3xl font-bold text-ink-primary">Profil Warga</h1>
          <p className="text-sm text-ink-secondary mt-1">{profile?.email}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={profile?.is_verified ? "normal" : "neutral"}>
            {profile?.is_verified ? (
              <>
                <CheckCircle2 className="w-3 h-3" /> Terverifikasi
              </>
            ) : (
              "Belum Terverifikasi"
            )}
          </Badge>
          <Button variant="subtle" size="sm" onClick={handleLogout}>
            <LogOut className="w-3.5 h-3.5" /> Keluar
          </Button>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setSavedMsg("");
          setFileError("");
          updateMutation.mutate();
        }}
        className="bg-pure-white border border-hairline rounded-[4px] p-6 space-y-5"
      >
        <h2 className="text-base font-semibold text-ink-primary">
          Informasi Akun
        </h2>

        <div className="flex flex-wrap items-center gap-4 pb-4 border-b border-hairline">
          <button
            type="button"
            onClick={handlePickFile}
            disabled={updateMutation.isPending}
            className="group relative w-20 h-20 rounded-full overflow-hidden shrink-0 border border-border-strong bg-surface-subtle flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
            title="Ubah foto profil"
          >
            {displayedAvatar && !avatarLoadError ? (
              <img
                src={displayedAvatar}
                alt="Foto profil"
                className="w-full h-full object-cover"
                onError={() => setAvatarLoadError(true)}
              />
            ) : (
              <span className="text-lg font-bold text-navy">
                {getInitials(fullName || profile?.full_name)}
              </span>
            )}
            <span className="absolute inset-0 bg-ink-primary/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
              <Camera className="w-5 h-5" />
            </span>
          </button>

          <div className="space-y-1.5 min-w-0">
            <p className="text-sm font-medium text-ink-primary">Foto Profil</p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleFileChange}
              />
              <Button
                type="button"
                variant="subtle"
                size="sm"
                onClick={handlePickFile}
                disabled={updateMutation.isPending}
              >
                <Upload className="w-3.5 h-3.5" />
                {displayedAvatar ? "Ganti Foto" : "Unggah Foto"}
              </Button>
              {selectedFile && (
                <Button
                  type="button"
                  variant="subtle"
                  size="sm"
                  onClick={handleCancelFile}
                  disabled={updateMutation.isPending}
                >
                  <X className="w-3.5 h-3.5" /> Batal
                </Button>
              )}
            </div>
            <p className="text-xs text-ink-muted truncate max-w-sm">
              {selectedFile
                ? `${selectedFile.name} — klik Simpan Perubahan untuk mengunggah.`
                : "Format JPG, PNG, atau WebP · Maksimal 2 MB"}
            </p>
            {fileError && (
              <p className="text-xs text-anomaly-high">{fileError}</p>
            )}
          </div>
        </div>

        <Input
          label="Nama Lengkap"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />

        {savedMsg && (
          <p className="text-xs text-normal font-medium">{savedMsg}</p>
        )}
        {updateMutation.isError && (
          <p className="text-xs text-anomaly-high">{errorMessage}</p>
        )}

        <Button
          type="submit"
          disabled={updateMutation.isPending || !fullName.trim()}
        >
          {submitLabel}
        </Button>
      </form>

      <section className="bg-pure-white border border-hairline rounded-[4px] p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-ink-primary">
            Perangkat & Sesi Aktif
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Cabut sesi pada perangkat lain jika Anda mencurigai aktivitas tidak
            sah.
          </p>
        </div>
        <SessionsPanel />
      </section>
    </div>
  );
}
