import React, { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { LogOut, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { userService } from "@/services/user.service";
import { extractApiError } from "@/lib/utils";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { SessionsPanel } from "@/components/admin/SessionsPanel";

export default function CitizenProfilePage() {
  const { profile, setProfile, logout } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(profile?.full_name || "");
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || "");
  const [savedMsg, setSavedMsg] = useState("");

  const updateMutation = useMutation({
    mutationFn: () =>
      userService.updateCurrentUser({
        full_name: fullName.trim(),
        ...(avatarUrl.trim() ? { avatar_url: avatarUrl.trim() } : {}),
      }),
    onSuccess: (updated) => {
      setProfile(updated);
      setSavedMsg("Profil berhasil diperbarui.");
    },
  });

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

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
          updateMutation.mutate();
        }}
        className="bg-pure-white border border-hairline rounded-[4px] p-6 space-y-4"
      >
        <h2 className="text-base font-semibold text-ink-primary">
          Informasi Akun
        </h2>
        <Input
          label="Nama Lengkap"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
        <Input
          label="URL Foto Profil (https://)"
          type="url"
          value={avatarUrl}
          onChange={(e) => setAvatarUrl(e.target.value)}
          placeholder="https://..."
        />
        {savedMsg && (
          <p className="text-xs text-normal font-medium">{savedMsg}</p>
        )}
        {updateMutation.isError && (
          <p className="text-xs text-anomaly-high">
            {extractApiError(updateMutation.error).display}
          </p>
        )}
        <Button type="submit" disabled={updateMutation.isPending}>
          {updateMutation.isPending ? "Menyimpan..." : "Simpan Perubahan"}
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
