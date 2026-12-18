import React from "react";
import { Link } from "react-router-dom";

export function Footer() {
  return (
    <footer className="border-t border-hairline bg-warm-white mt-20">
      <div className="max-w-[1280px] mx-auto px-6 lg:px-12 py-12 grid grid-cols-1 md:grid-cols-4 gap-8 text-sm">
        <div className="md:col-span-2">
          <div className="flex items-center gap-2.5 mb-3">
            <span className="w-6 h-6 bg-navy text-ink-inverse flex items-center justify-center font-bold text-xs rounded-[2px] border-b-2 border-gold">
              P
            </span>
            <span className="font-bold text-navy tracking-tight">
              PANARA — Pantau Negara
            </span>
          </div>
          <p className="text-ink-secondary max-w-md leading-relaxed">
            Platform transparansi dan akuntabilitas anggaran publik yang
            mengubah data APBN dan APBD menjadi Nota Kas digital yang mudah
            diawasi bersama masyarakat.
          </p>
          <p className="text-xs text-ink-muted mt-4">
            Kepatuhan privasi UU No. 27 Tahun 2022 (UU PDP). Simulator pajak
            berjalan 100% di peramban tanpa mengirim data penghasilan ke server.
          </p>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted mb-3">
            Eksplorasi Publik
          </h4>
          <ul className="space-y-2 text-ink-secondary">
            <li>
              <Link to="/wilayah/00" className="hover:text-navy">
                Anggaran Wilayah
              </Link>
            </li>
            <li>
              <Link to="/nota-kas" className="hover:text-navy">
                Katalog Nota Kas
              </Link>
            </li>
            <li>
              <Link to="/radar-anomali" className="hover:text-navy">
                Radar Deviasi Harga
              </Link>
            </li>
            <li>
              <Link to="/berita" className="hover:text-navy">
                Civic News
              </Link>
            </li>
            <li>
              <Link to="/uangmu-jadi-apa" className="hover:text-navy">
                Uangmu Jadi Apa?
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted mb-3">
            Akses Akun
          </h4>
          <ul className="space-y-2 text-ink-secondary">
            <li>
              <Link to="/masuk" className="hover:text-navy">
                Masuk Warga (Google)
              </Link>
            </li>
            <li>
              <Link to="/admin/login" className="hover:text-navy">
                Portal Admin Pemerintah
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-hairline">
        <div className="max-w-[1280px] mx-auto px-6 lg:px-12 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <span>© 2026 PANARA — Pantau Negara</span>
          <span className="font-mono">
            Kode Wilayah Kemendagri · Zone-Adjusted IKK BPS
          </span>
        </div>
      </div>
    </footer>
  );
}
