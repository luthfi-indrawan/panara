import React from "react";
import { Link } from "react-router-dom";
import { ShieldOff } from "lucide-react";

export default function ForbiddenPage() {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center px-6 text-center space-y-4">
      <span className="p-3 bg-anomaly-high-bg text-anomaly-high rounded-[4px]">
        <ShieldOff className="w-8 h-8" />
      </span>
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-anomaly-high">
        HTTP 403 · Akses Ditolak
      </p>
      <h1 className="text-3xl font-bold text-ink-primary">
        Anda Tidak Memiliki Izin
      </h1>
      <p className="text-sm text-ink-secondary max-w-md">
        Halaman ini dibatasi berdasarkan peran akun atau tingkat yurisdiksi
        wilayah Kemendagri Anda.
      </p>
      <Link
        to="/"
        className="mt-2 inline-block bg-navy text-ink-inverse text-sm font-medium px-5 py-2.5 rounded-[2px] hover:bg-navy-hover"
      >
        Kembali ke Beranda
      </Link>
    </div>
  );
}
