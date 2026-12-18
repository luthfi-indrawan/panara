import React from "react";
import { Link } from "react-router-dom";
import Lottie from "lottie-react";
import notFoundAnim from "@/assets/lottie/not-found.json";

export default function NotFoundPage() {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center px-6 text-center space-y-4">
      <div className="w-28 h-28">
        <Lottie animationData={notFoundAnim} loop />
      </div>
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-gold">
        HTTP 404 · Halaman Tidak Ditemukan
      </p>
      <h1 className="text-3xl font-bold text-ink-primary">
        Alamat Tujuan Tidak Tersedia
      </h1>
      <p className="text-sm text-ink-secondary max-w-md">
        Halaman atau dokumen anggaran yang Anda cari mungkin telah dipindahkan
        atau URL tidak sesuai.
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
