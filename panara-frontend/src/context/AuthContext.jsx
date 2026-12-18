import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { api, setAccessToken, setOnSessionExpired } from "@/lib/api";
import { getRegionLevelFromCode } from "@/lib/utils";

const AuthContext = createContext(null);

function decodeJwtPayload(token) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join(""),
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [accessTokenState, setAccessTokenState] = useState(null);
  const [role, setRole] = useState(null); // 'USER' | 'ADMIN' | null
  const [regionCode, setRegionCode] = useState(null);
  const [profile, setProfile] = useState(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);

  const clearAuth = useCallback(() => {
    setAccessToken(null);
    setAccessTokenState(null);
    setRole(null);
    setRegionCode(null);
    setProfile(null);
  }, []);

  const fetchProfileByRole = useCallback(async (detectedRole) => {
    if (detectedRole === "USER") {
      const res = await api.get("/users/me");
      setProfile(res.data?.result || null);
      return res.data?.result || null;
    }
    if (detectedRole === "ADMIN") {
      const res = await api.get("/admins/me");
      const adminData = res.data?.result || null;
      setProfile(adminData);
      if (adminData?.region?.region_code) {
        setRegionCode(adminData.region.region_code);
      }
      return adminData;
    }
    return null;
  }, []);

  const applySession = useCallback((token, actorRole, actorProfile = null) => {
    setAccessToken(token);
    setAccessTokenState(token);
    const claims = decodeJwtPayload(token);
    const resolvedRole = actorRole || claims?.role || null;
    const resolvedRegion =
      actorProfile?.region?.region_code || claims?.region_code || null;
    setRole(resolvedRole);
    setRegionCode(resolvedRegion);
    if (actorProfile) {
      setProfile(actorProfile);
    }
  }, []);

  // Silent refresh on initial bootstrap
  useEffect(() => {
    setOnSessionExpired(clearAuth);
    let mounted = true;
    async function bootstrap() {
      try {
        const res = await api.post("/auth/refresh", {});
        const token = res?.data?.result?.access_token;
        if (token && mounted) {
          const claims = decodeJwtPayload(token);
          const detectedRole = claims?.role || null;
          setAccessToken(token);
          setAccessTokenState(token);
          setRole(detectedRole);
          setRegionCode(claims?.region_code || null);
          try {
            await fetchProfileByRole(detectedRole);
          } catch {
            // Profile fetch failed but token may still be cleared if revoked
          }
        }
      } catch {
        // No active session cookie — guest mode
        if (mounted) clearAuth();
      } finally {
        if (mounted) setIsBootstrapping(false);
      }
    }
    bootstrap();
    return () => {
      mounted = false;
    };
  }, [clearAuth, fetchProfileByRole]);

  const loginWithGoogle = useCallback(
    async (idToken) => {
      const res = await api.post("/auth/user/oauth", { id_token: idToken });
      const result = res.data?.result;
      applySession(result.access_token, "USER", result.user);
      return result;
    },
    [applySession],
  );

  const loginAsAdmin = useCallback(
    async (email, password) => {
      const res = await api.post("/auth/admin/login", { email, password });
      const result = res.data?.result;
      applySession(result.access_token, "ADMIN", result.admin);
      return result;
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      // Proceed clearing local memory even if server call fails
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const refreshProfile = useCallback(async () => {
    if (!role) return null;
    return fetchProfileByRole(role);
  }, [role, fetchProfileByRole]);

  const adminLevel = useMemo(
    () => (role === "ADMIN" ? getRegionLevelFromCode(regionCode) : null),
    [role, regionCode],
  );

  const value = useMemo(
    () => ({
      accessToken: accessTokenState,
      isAuthenticated: Boolean(accessTokenState && role),
      role,
      regionCode,
      adminLevel,
      profile,
      isBootstrapping,
      loginWithGoogle,
      loginAsAdmin,
      logout,
      refreshProfile,
      setProfile,
      clearAuth,
    }),
    [
      accessTokenState,
      role,
      regionCode,
      adminLevel,
      profile,
      isBootstrapping,
      loginWithGoogle,
      loginAsAdmin,
      logout,
      refreshProfile,
      clearAuth,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
