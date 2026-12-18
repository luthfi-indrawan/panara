import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Shield } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { extractApiError } from "@/lib/utils";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

const loginSchema = z.object({
  email: z.string().email("Format email dinas tidak valid"),
  password: z.string().min(1, "Kata sandi wajib diisi"),
});

export default function AdminLoginPage() {
  const { loginAsAdmin } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values) => {
    setServerError("");
    try {
      await loginAsAdmin(values.email, values.password);
      navigate("/admin", { replace: true });
    } catch (err) {
      const parsed = extractApiError(err);
      if (parsed.code === 429) {
        setServerError(
          "Terlalu banyak percobaan gagal. Silakan tunggu beberapa menit (429).",
        );
      } else if (parsed.code === 403) {
        setServerError(
          "Akun Admin ini dinonaktifkan oleh administrator tingkat atas (403).",
        );
      } else {
        setServerError(parsed.display);
      }
    }
  };

  return (
    <div className="min-h-screen bg-surface-navy-deep flex items-center justify-center px-6 py-12">
      <div className="w-full max-w-md bg-pure-white rounded-[4px] shadow-[var(--shadow-popover)] p-8 space-y-6">
        <div className="flex items-center gap-3 border-b border-hairline pb-4">
          <span className="w-9 h-9 bg-navy text-gold-bright flex items-center justify-center rounded-[2px]">
            <Shield className="w-5 h-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-ink-primary">
              Portal Admin Pemerintah
            </h1>
            <p className="text-xs text-ink-muted">
              PANARA Multi-Tier Jurisdiction Console
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <Input
            label="Email Dinas"
            type="email"
            placeholder="operator@instansi.go.id"
            autoComplete="email"
            error={errors.email?.message}
            {...register("email")}
          />
          <Input
            label="Kata Sandi"
            type="password"
            placeholder="••••••••••••"
            autoComplete="current-password"
            error={errors.password?.message}
            {...register("password")}
          />

          {serverError && (
            <div className="p-3 bg-anomaly-high-bg border-l-2 border-anomaly-high text-xs text-anomaly-high rounded-[2px]">
              {serverError}
            </div>
          )}

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting
              ? "Memverifikasi Kredensial..."
              : "Masuk Console Admin"}
          </Button>
        </form>

        <div className="text-center pt-2 border-t border-hairline">
          <Link to="/" className="text-xs text-ink-muted hover:text-navy">
            ← Kembali ke Portal Publik
          </Link>
        </div>
      </div>
    </div>
  );
}
