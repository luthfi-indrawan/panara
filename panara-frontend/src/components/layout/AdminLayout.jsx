import React, { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Wallet,
  UploadCloud,
  ReceiptText,
  ShieldAlert,
  Newspaper,
  History,
  Users,
  SlidersHorizontal,
  Settings,
  LogOut,
  Menu,
  X,
  ExternalLink,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useRegionScope } from "@/hooks/useRegionScope";
import { cn } from "@/lib/utils";

export function AdminLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { profile, logout } = useAuth();
  const { regionCode, levelLabel, canManageAdmins, canManageIkk } =
    useRegionScope();
  const navigate = useNavigate();

  const navItems = [
    { to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true },
    { to: "/admin/anggaran", label: "Anggaran Sektor", icon: Wallet },
    { to: "/admin/ingestion", label: "Ingestion CSV", icon: UploadCloud },
    { to: "/admin/nota-kas", label: "Nota Kas", icon: ReceiptText },
    {
      to: "/admin/klarifikasi",
      label: "Anomali & Klarifikasi",
      icon: ShieldAlert,
    },
    { to: "/admin/berita", label: "Civic News", icon: Newspaper },
    { to: "/admin/log-audit", label: "Log Audit", icon: History },
    ...(canManageAdmins
      ? [
          {
            to: "/admin/manajemen-admin",
            label: "Manajemen Admin",
            icon: Users,
          },
        ]
      : []),
    ...(canManageIkk
      ? [
          {
            to: "/admin/master-ikk",
            label: "Master IKK BPS",
            icon: SlidersHorizontal,
          },
        ]
      : []),
    { to: "/admin/pengaturan", label: "Pengaturan & Sesi", icon: Settings },
  ];

  const handleLogout = async () => {
    await logout();
    navigate("/admin/login");
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-navy text-ink-inverse">
      <div className="px-5 py-5 border-b border-white/10">
        <Link to="/admin" className="flex items-center gap-2.5">
          <span className="w-7 h-7 bg-gold text-navy flex items-center justify-center font-bold text-sm rounded-[2px]">
            P
          </span>
          <div className="leading-tight">
            <span className="font-bold tracking-tight text-sm block">
              PANARA Console
            </span>
            <span className="text-[10px] uppercase tracking-[0.1em] text-white/60 block">
              {levelLabel} · {regionCode}
            </span>
          </div>
        </Link>
      </div>

      <nav
        className="flex-1 overflow-y-auto px-3 py-4 space-y-1"
        aria-label="Menu Admin"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 px-3 py-2 text-sm rounded-[2px] border-l-2 transition-colors",
                  isActive
                    ? "bg-white/10 text-white border-gold font-medium"
                    : "text-white/75 border-transparent hover:bg-white/5 hover:text-white",
                )
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="text-xs">
          <p className="font-medium text-white truncate">
            {profile?.full_name || "Admin Instansi"}
          </p>
          <p className="text-white/60 truncate">
            {profile?.department_name || profile?.email}
          </p>
        </div>
        <div className="flex items-center justify-between pt-2 border-t border-white/10">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs text-white/75 hover:text-white"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Portal Publik
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 text-xs text-white/75 hover:text-gold-bright cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-warm-white">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-ink-primary/50"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-[260px] h-full">{sidebarContent}</div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-pure-white border-b border-hairline flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="p-2 text-ink-primary cursor-pointer"
            aria-label="Menu"
          >
            {mobileOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>
          <span className="text-sm font-semibold text-navy">
            PANARA Console
          </span>
          <span className="text-xs font-mono text-ink-muted">{regionCode}</span>
        </header>

        <main className="flex-1 p-5 sm:p-7 lg:p-8 max-w-[1400px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
