import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Settings,
  User,
  Mail,
  Hash,
  Building2,
  MapPin,
  Lock,
  Monitor,
  Copy,
  Check,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { SessionsPanel } from "@/components/admin/SessionsPanel";

const getInitials = (name) => {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
};

function ProfileField({
  label,
  value,
  icon: Icon,
  mono = false,
  copyKey,
  copiedKey,
  onCopy,
}) {
  const hasValue = value != null && String(value).trim() !== "";
  const isCopied = Boolean(copyKey && copiedKey === copyKey);

  return (
    <div className="p-4 rounded-[4px] border border-hairline bg-surface-subtle/35 flex flex-col justify-between gap-1.5 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted inline-flex items-center gap-1.5">
          {Icon && <Icon className="w-3.5 h-3.5 text-navy/70 shrink-0" />}
          <span>{label}</span>
        </p>

        {hasValue && copyKey && (
          <button
            type="button"
            onClick={() => onCopy(copyKey, value)}
            title={`Salin ${label}`}
            aria-label={`Salin ${label}`}
            className="inline-flex items-center gap-1 text-[11px] font-mono text-ink-muted hover:text-navy transition cursor-pointer shrink-0"
          >
            {isCopied ? (
              <>
                <Check className="w-3 h-3 text-spent" />
                <span className="text-spent font-semibold">Disalin</span>
              </>
            ) : (
              <Copy className="w-3 h-3" />
            )}
          </button>
        )}
      </div>

      <p
        className={`text-sm break-words ${
          hasValue
            ? mono
              ? "font-mono font-semibold text-navy"
              : "font-semibold text-ink-primary"
            : "text-ink-muted"
        }`}
      >
        {hasValue ? value : "—"}
      </p>
    </div>
  );
}

export default function AdminSettingsPage() {
  const { profile } = useAuth();
  const [copiedKey, setCopiedKey] = useState(null);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopy = async (key, text) => {
    try {
      await navigator.clipboard.writeText(String(text));
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      // Abaikan jika browser memblokir clipboard API
    }
  };

  const fullName = profile?.full_name || "";
  const email = profile?.email || "";
  const nip = profile?.nip || "";
  const departmentName = profile?.department_name || "";

  const regionCode = profile?.region?.region_code || "";
  const regionName = profile?.region?.name || "";
  const regionLevel = profile?.region?.level;
  const hasRegionLevel = regionLevel != null && regionLevel !== "";
  const hasAnyRegion = Boolean(regionCode || regionName || hasRegionLevel);

  const initials = useMemo(() => getInitials(fullName), [fullName]);

  return (
    <div className="space-y-6 pb-8">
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
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[#F3D58D]">
                <Settings className="w-3 h-3" />
                Akun &amp; Keamanan
              </span>
              {regionCode && (
                <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/80 font-mono">
                  {regionCode}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Pengaturan &amp; Sesi Aktif
            </h1>
            <p className="text-xs sm:text-sm text-white/80 max-w-2xl">
              Informasi profil dinas (read-only) dan manajemen perangkat login
              aktif.
            </p>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] bg-white/10 border border-white/20 text-xs font-medium text-white/90 shrink-0 self-start sm:self-end">
            <Lock className="w-3.5 h-3.5 text-[#F3D58D]" />
            Profil Read-Only
          </span>
        </div>
      </header>

      {/* Profil Dinas (Read-Only) */}
      <section className="bg-pure-white border border-hairline border-t-4 border-t-navy rounded-[6px] p-5 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-hairline">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-[6px] bg-navy text-[#F3D58D] flex items-center justify-center font-bold text-base tracking-wide shrink-0 border border-gold/30">
              {initials ? initials : <User className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-ink-primary truncate">
                {fullName || "Profil Dinas"}
              </h2>
              {(departmentName || email) && (
                <p className="text-xs text-ink-secondary truncate mt-0.5">
                  {departmentName || email}
                </p>
              )}
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-subtle border border-hairline text-[11px] font-semibold text-ink-secondary shrink-0 self-start sm:self-center">
            <ShieldCheck className="w-3.5 h-3.5 text-navy" />
            Data Terkelola Pusat
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <ProfileField label="Nama Lengkap" value={fullName} icon={User} />
          <ProfileField
            label="Email Dinas"
            value={email}
            icon={Mail}
            copyKey="email"
            copiedKey={copiedKey}
            onCopy={handleCopy}
          />
          <ProfileField
            label="NIP"
            value={nip}
            icon={Hash}
            mono
            copyKey="nip"
            copiedKey={copiedKey}
            onCopy={handleCopy}
          />
          <ProfileField
            label="OPD / Instansi"
            value={departmentName}
            icon={Building2}
          />

          {/* Yurisdiksi Wilayah */}
          <div className="md:col-span-2 p-4 rounded-[4px] border border-navy/15 border-l-4 border-l-navy bg-navy/[0.03] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-gold shrink-0" />
                <span>Yurisdiksi Wilayah</span>
              </p>

              {regionCode && (
                <button
                  type="button"
                  onClick={() => handleCopy("region_code", regionCode)}
                  title={`Salin kode wilayah: ${regionCode}`}
                  aria-label="Salin kode wilayah"
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-ink-muted hover:text-navy transition cursor-pointer shrink-0"
                >
                  {copiedKey === "region_code" ? (
                    <>
                      <Check className="w-3 h-3 text-spent" />
                      <span className="text-spent font-semibold">Disalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span className="hidden sm:inline">Salin Kode</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {hasAnyRegion ? (
              <div className="flex flex-wrap items-center gap-2">
                {regionCode && (
                  <span className="px-2 py-0.5 rounded-[3px] bg-navy text-white font-mono text-xs font-semibold">
                    {regionCode}
                  </span>
                )}
                {regionName && (
                  <span className="text-sm font-bold text-navy">
                    {regionName}
                  </span>
                )}
                {hasRegionLevel && (
                  <span className="px-2 py-0.5 rounded-full bg-pure-white border border-hairline font-mono text-[11px] font-semibold text-ink-secondary">
                    Level {regionLevel}
                  </span>
                )}
              </div>
            ) : (
              <p className="text-sm text-ink-muted">—</p>
            )}
          </div>
        </div>

        <p className="text-xs text-ink-muted inline-flex items-start gap-2 pt-2 border-t border-hairline w-full">
          <Lock className="w-3.5 h-3.5 text-navy/60 shrink-0 mt-0.5" />
          <span>
            Informasi profil dinas bersifat baca-saja (read-only) dan tidak
            dapat diubah langsung dari halaman ini.
          </span>
        </p>
      </section>

      {/* Perangkat & Sesi Aktif */}
      <section className="bg-pure-white border border-hairline rounded-[6px] p-5 sm:p-6 space-y-4 shadow-[0_1px_2px_rgba(15,37,68,0.04)]">
        <div className="border-b border-hairline pb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-ink-primary flex items-center gap-2">
              <Monitor className="w-4 h-4 text-gold" />
              Perangkat &amp; Sesi Aktif
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Pantau perangkat yang sedang login dan cabut akses sesi yang tidak
              dikenali.
            </p>
          </div>
        </div>

        <SessionsPanel />
      </section>
    </div>
  );
}
