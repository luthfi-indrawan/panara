import React, { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { Menu, X, User, Shield, LogOut } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { to: "/", label: "Ringkasan", end: true },
  { to: "/wilayah/00", label: "Wilayah" },
  { to: "/nota-kas", label: "Nota Kas" },
  { to: "/radar-anomali", label: "Radar Anomali" },
  { to: "/berita", label: "Civic News" },
  { to: "/uangmu-jadi-apa", label: "Simulasi Pajak" },
];

export function Navbar() {
  const [open, setOpen] = useState(false);
  const { isAuthenticated, role, profile, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/");
  };

  return (
    <header className="sticky top-0 z-40 bg-warm-white/95 backdrop-blur-sm border-b border-hairline">
      <div className="max-w-[1280px] mx-auto px-6 lg:px-12 h-16 flex items-center justify-between gap-6">
        <Link to="/" className="flex items-center gap-2.5 shrink-0">
          <span className="w-7 h-7 bg-navy text-ink-inverse flex items-center justify-center font-bold text-sm rounded-[2px] border-b-2 border-gold">
            P
          </span>
          <div className="leading-tight">
            <span className="font-bold tracking-tight text-navy text-base block">
              PANARA
            </span>
            <span className="text-[10px] uppercase tracking-[0.12em] text-ink-muted block -mt-0.5">
              Pantau Negara
            </span>
          </div>
        </Link>

        <nav
          className="hidden lg:flex items-center gap-6"
          aria-label="Navigasi utama"
        >
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  "text-sm font-medium py-1 border-b-2 transition-colors",
                  isActive
                    ? "text-navy border-gold"
                    : "text-ink-secondary border-transparent hover:text-navy",
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden lg:flex items-center gap-3 shrink-0">
          {!isAuthenticated && (
            <>
              <Link
                to="/admin/login"
                className="text-xs font-medium text-ink-muted hover:text-navy px-2 py-1.5"
              >
                Portal Admin
              </Link>
              <Link
                to="/masuk"
                className="text-sm font-medium bg-navy text-ink-inverse px-4 py-2 rounded-[2px] hover:bg-navy-hover transition-colors"
              >
                Masuk Warga
              </Link>
            </>
          )}
          {isAuthenticated && role === "USER" && (
            <div className="flex items-center gap-3">
              <Link
                to="/profil"
                className="flex items-center gap-2 text-sm font-medium text-ink-primary hover:text-navy"
              >
                {profile?.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.full_name || "Profil"}
                    className="w-7 h-7 rounded-full object-cover border border-hairline"
                  />
                ) : (
                  <span className="w-7 h-7 rounded-full bg-navy-soft text-navy flex items-center justify-center">
                    <User className="w-3.5 h-3.5" />
                  </span>
                )}
                <span className="max-w-[140px] truncate">
                  {profile?.full_name || "Profil"}
                </span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                title="Keluar"
                className="p-1.5 text-ink-muted hover:text-anomaly-high cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
          {isAuthenticated && role === "ADMIN" && (
            <Link
              to="/admin"
              className="inline-flex items-center gap-2 text-sm font-medium bg-navy text-ink-inverse px-3.5 py-2 rounded-[2px] hover:bg-navy-hover"
            >
              <Shield className="w-4 h-4 text-gold-bright" />
              Console Admin
            </Link>
          )}
        </div>

        <button
          type="button"
          className="lg:hidden p-2 text-ink-primary cursor-pointer"
          onClick={() => setOpen((v) => !v)}
          aria-label="Toggle menu navigasi"
        >
          {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {open && (
        <div className="lg:hidden border-t border-hairline bg-warm-white px-6 py-4 space-y-2">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                cn(
                  "block py-2 text-sm font-medium border-b border-hairline/60",
                  isActive ? "text-navy font-semibold" : "text-ink-secondary",
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
          <div className="pt-3 flex flex-col gap-2">
            {!isAuthenticated ? (
              <>
                <Link
                  to="/masuk"
                  onClick={() => setOpen(false)}
                  className="text-center text-sm font-medium bg-navy text-ink-inverse py-2.5 rounded-[2px]"
                >
                  Masuk Warga
                </Link>
                <Link
                  to="/admin/login"
                  onClick={() => setOpen(false)}
                  className="text-center text-xs font-medium text-ink-secondary py-2"
                >
                  Portal Admin Pemerintah
                </Link>
              </>
            ) : (
              <Link
                to={role === "ADMIN" ? "/admin" : "/profil"}
                onClick={() => setOpen(false)}
                className="text-center text-sm font-medium bg-navy text-ink-inverse py-2.5 rounded-[2px]"
              >
                {role === "ADMIN" ? "Buka Console Admin" : "Profil Saya"}
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
