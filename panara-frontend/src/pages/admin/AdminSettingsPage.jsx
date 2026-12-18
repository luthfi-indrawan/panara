import React from "react";
import { useAuth } from "@/context/AuthContext";
import { SessionsPanel } from "@/components/admin/SessionsPanel";

export default function AdminSettingsPage() {
  const { profile } = useAuth();

  return (
    <div className="max-w-3xl space-y-8">
      <div className="border-b border-hairline pb-4">
        <h1 className="text-2xl font-bold text-ink-primary">
          Pengaturan & Sesi Aktif
        </h1>
        <p className="text-sm text-ink-secondary mt-0.5">
          Informasi profil dinas (read-only) dan manajemen perangkat login
          aktif.
        </p>
      </div>

      <section className="bg-pure-white border border-hairline rounded-[4px] p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
        <div>
          <p className="text-xs uppercase tracking-[0.06em] text-ink-muted">
            Nama Lengkap
          </p>
          <p className="font-medium text-ink-primary mt-0.5">
            {profile?.full_name || "—"}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.06em] text-ink-muted">
            Email Dinas
          </p>
          <p className="font-medium text-ink-primary mt-0.5">
            {profile?.email || "—"}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.06em] text-ink-muted">
            NIP
          </p>
          <p className="font-mono text-ink-primary mt-0.5">
            {profile?.nip || "—"}
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.06em] text-ink-muted">
            OPD / Instansi
          </p>
          <p className="font-medium text-ink-primary mt-0.5">
            {profile?.department_name || "—"}
          </p>
        </div>
        <div className="sm:col-span-2">
          <p className="text-xs uppercase tracking-[0.06em] text-ink-muted">
            Yurisdiksi Wilayah
          </p>
          <p className="font-mono font-semibold text-navy mt-0.5">
            {profile?.region?.region_code} — {profile?.region?.name} (Level{" "}
            {profile?.region?.level})
          </p>
        </div>
      </section>

      <section className="bg-pure-white border border-hairline rounded-[4px] p-6 space-y-4">
        <h2 className="text-base font-semibold text-ink-primary">
          Perangkat & Sesi Aktif
        </h2>
        <SessionsPanel />
      </section>
    </div>
  );
}
