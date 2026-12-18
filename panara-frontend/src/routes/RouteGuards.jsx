import React from "react";
import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";

function BootstrapLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-warm-white text-sm text-ink-muted">
      Memeriksa sesi keamanan...
    </div>
  );
}

export function GuestOnly() {
  const { isAuthenticated, role, isBootstrapping } = useAuth();
  if (isBootstrapping) return <BootstrapLoader />;
  if (isAuthenticated) {
    return <Navigate to={role === "ADMIN" ? "/admin" : "/"} replace />;
  }
  return <Outlet />;
}

export function RequireRole({ allowedRoles = [] }) {
  const { isAuthenticated, role, isBootstrapping } = useAuth();
  if (isBootstrapping) return <BootstrapLoader />;

  if (!isAuthenticated) {
    if (allowedRoles.includes("ADMIN") && !allowedRoles.includes("USER")) {
      return <Navigate to="/admin/login" replace />;
    }
    return <Navigate to="/masuk" replace />;
  }

  if (!allowedRoles.includes(role)) {
    if (role === "ADMIN" && allowedRoles.includes("USER")) {
      return <Navigate to="/admin/pengaturan" replace />;
    }
    return <Navigate to="/akses-ditolak" replace />;
  }

  return <Outlet />;
}

export function RequireAdminLevel({ allowedLevels = [] }) {
  const { isAuthenticated, role, adminLevel, isBootstrapping } = useAuth();
  if (isBootstrapping) return <BootstrapLoader />;
  if (!isAuthenticated) return <Navigate to="/admin/login" replace />;
  if (role !== "ADMIN" || !allowedLevels.includes(adminLevel)) {
    return <Navigate to="/akses-ditolak" replace />;
  }
  return <Outlet />;
}
