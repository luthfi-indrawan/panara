import React, { Suspense, lazy } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { GuestOnly, RequireAdminLevel, RequireRole } from "./RouteGuards";

// Public pages
const LandingPage = lazy(() => import("@/pages/public/LandingPage"));
const RegionExplorerPage = lazy(
  () => import("@/pages/public/RegionExplorerPage"),
);
const ReceiptCatalogPage = lazy(
  () => import("@/pages/public/ReceiptCatalogPage"),
);
const ReceiptDetailPage = lazy(
  () => import("@/pages/public/ReceiptDetailPage"),
);
const AnomalyRadarPage = lazy(() => import("@/pages/public/AnomalyRadarPage"));
const NewsListPage = lazy(() => import("@/pages/public/NewsListPage"));
const NewsDetailPage = lazy(() => import("@/pages/public/NewsDetailPage"));
const TaxSimulatorPage = lazy(() => import("@/pages/public/TaxSimulatorPage"));

// Auth & citizen pages
const CitizenLoginPage = lazy(() => import("@/pages/auth/CitizenLoginPage"));
const AdminLoginPage = lazy(() => import("@/pages/auth/AdminLoginPage"));
const CitizenProfilePage = lazy(
  () => import("@/pages/auth/CitizenProfilePage"),
);

// Admin pages
const AdminDashboardPage = lazy(
  () => import("@/pages/admin/AdminDashboardPage"),
);
const AdminBudgetsPage = lazy(() => import("@/pages/admin/AdminBudgetsPage"));
const AdminIngestionPage = lazy(
  () => import("@/pages/admin/AdminIngestionPage"),
);
const AdminIngestionDetailPage = lazy(
  () => import("@/pages/admin/AdminIngestionDetailPage"),
);
const AdminReceiptsPage = lazy(() => import("@/pages/admin/AdminReceiptsPage"));
const AdminReceiptFormPage = lazy(
  () => import("@/pages/admin/AdminReceiptFormPage"),
);
const AdminClarificationsPage = lazy(
  () => import("@/pages/admin/AdminClarificationsPage"),
);
const AdminNewsPage = lazy(() => import("@/pages/admin/AdminNewsPage"));
const AdminNewsFormPage = lazy(() => import("@/pages/admin/AdminNewsFormPage"));
const AdminAuditLogsPage = lazy(
  () => import("@/pages/admin/AdminAuditLogsPage"),
);
const AdminManagementPage = lazy(
  () => import("@/pages/admin/AdminManagementPage"),
);
const AdminMasterIkkPage = lazy(
  () => import("@/pages/admin/AdminMasterIkkPage"),
);
const AdminSettingsPage = lazy(() => import("@/pages/admin/AdminSettingsPage"));

// System pages
const ForbiddenPage = lazy(() => import("@/pages/system/ForbiddenPage"));
const NotFoundPage = lazy(() => import("@/pages/system/NotFoundPage"));

function PageFallback() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center text-sm text-ink-muted">
      Memuat halaman...
    </div>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Suspense fallback={<PageFallback />}>
        <Routes>
          {/* Public Layout Routes */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<LandingPage />} />
            <Route
              path="/wilayah/:regionCode"
              element={<RegionExplorerPage />}
            />
            <Route path="/nota-kas" element={<ReceiptCatalogPage />} />
            <Route path="/nota-kas/:id" element={<ReceiptDetailPage />} />
            <Route path="/radar-anomali" element={<AnomalyRadarPage />} />
            <Route path="/berita" element={<NewsListPage />} />
            <Route path="/berita/:slug" element={<NewsDetailPage />} />
            <Route path="/uangmu-jadi-apa" element={<TaxSimulatorPage />} />
            <Route path="/akses-ditolak" element={<ForbiddenPage />} />

            {/* Citizen Profile */}
            <Route element={<RequireRole allowedRoles={["USER"]} />}>
              <Route path="/profil" element={<CitizenProfilePage />} />
            </Route>

            {/* Guest-only citizen login */}
            <Route element={<GuestOnly />}>
              <Route path="/masuk" element={<CitizenLoginPage />} />
            </Route>

            {/* 404 */}
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          {/* Guest-only admin login */}
          <Route element={<GuestOnly />}>
            <Route path="/admin/login" element={<AdminLoginPage />} />
          </Route>

          {/* Admin Console Routes (No Lenis / ScrollTrigger) */}
          <Route element={<RequireRole allowedRoles={["ADMIN"]} />}>
            <Route element={<AdminLayout />}>
              <Route path="/admin" element={<AdminDashboardPage />} />
              <Route path="/admin/anggaran" element={<AdminBudgetsPage />} />
              <Route path="/admin/ingestion" element={<AdminIngestionPage />} />
              <Route
                path="/admin/ingestion/:jobId"
                element={<AdminIngestionDetailPage />}
              />
              <Route path="/admin/nota-kas" element={<AdminReceiptsPage />} />
              <Route
                path="/admin/nota-kas/baru"
                element={<AdminReceiptFormPage />}
              />
              <Route
                path="/admin/nota-kas/:id/edit"
                element={<AdminReceiptFormPage />}
              />
              <Route
                path="/admin/klarifikasi"
                element={<AdminClarificationsPage />}
              />
              <Route path="/admin/berita" element={<AdminNewsPage />} />
              <Route
                path="/admin/berita/baru"
                element={<AdminNewsFormPage />}
              />
              <Route
                path="/admin/berita/:id/edit"
                element={<AdminNewsFormPage />}
              />
              <Route path="/admin/log-audit" element={<AdminAuditLogsPage />} />
              <Route path="/admin/pengaturan" element={<AdminSettingsPage />} />

              {/* Level 1 & 2 Admin */}
              <Route element={<RequireAdminLevel allowedLevels={[1, 2]} />}>
                <Route
                  path="/admin/manajemen-admin"
                  element={<AdminManagementPage />}
                />
              </Route>

              {/* Level 1 Central Admin Only */}
              <Route element={<RequireAdminLevel allowedLevels={[1]} />}>
                <Route
                  path="/admin/master-ikk"
                  element={<AdminMasterIkkPage />}
                />
              </Route>
            </Route>
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
