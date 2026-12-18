import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GoogleLogin } from "@react-oauth/google";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { GOOGLE_CLIENT_ID } from "@/lib/constants";
import { extractApiError } from "@/lib/utils";

export default function CitizenLoginPage() {
  const { loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSuccess = async (credentialResponse) => {
    setErrorMsg("");
    setLoading(true);
    try {
      await loginWithGoogle(credentialResponse.credential);
      navigate("/", { replace: true });
    } catch (err) {
      setErrorMsg(extractApiError(err, "Gagal masuk dengan Google.").display);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-6 py-12">
      <div className="w-full max-w-md bg-pure-white border border-hairline rounded-[4px] shadow-[var(--shadow-float-soft)] p-8 space-y-6 text-center">
        <div>
          <span className="w-9 h-9 bg-navy text-ink-inverse inline-flex items-center justify-center font-bold rounded-[2px] border-b-2 border-gold mb-3">
            P
          </span>
          <h1 className="text-2xl font-bold text-ink-primary">
            Masuk Warga PANARA
          </h1>
          <p className="text-sm text-ink-secondary mt-1.5">
            Masuk dengan akun Google untuk mengirim feedback, mengajukan
            pertanyaan, dan mendukung laporan pengawasan warga.
          </p>
        </div>

        <div className="flex flex-col items-center justify-center py-2">
          {GOOGLE_CLIENT_ID ? (
            <GoogleLogin
              onSuccess={handleSuccess}
              onError={() =>
                setErrorMsg("Proses autentikasi Google dibatalkan atau gagal.")
              }
              useOneTap={false}
            />
          ) : (
            <div className="p-4 bg-surface-subtle border border-hairline rounded-[2px] text-xs text-ink-secondary text-left">
              <p className="font-semibold text-ink-primary mb-1">
                Konfigurasi Diperlukan
              </p>
              <p>
                Isi <code className="font-mono">VITE_GOOGLE_CLIENT_ID</code> di
                file <code className="font-mono">.env</code> untuk mengaktifkan
                tombol Google OAuth.
              </p>
            </div>
          )}
          {loading && (
            <p className="text-xs text-ink-muted mt-3">Memverifikasi sesi...</p>
          )}
          {errorMsg && (
            <p className="text-xs text-anomaly-high mt-3 bg-anomaly-high-bg px-3 py-2 rounded-[2px]">
              {errorMsg}
            </p>
          )}
        </div>

        <div className="pt-4 border-t border-hairline text-xs text-ink-muted space-y-2">
          <p className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-normal" />
            Token akses disimpan hanya di memori peramban (HttpOnly Refresh
            Cookie).
          </p>
          <p>
            Pejabat atau operator instansi?{" "}
            <Link
              to="/admin/login"
              className="text-navy font-semibold hover:underline"
            >
              Masuk Portal Admin
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
