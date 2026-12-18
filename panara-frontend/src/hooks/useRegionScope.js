import { useMemo } from "react";
import { useAuth } from "@/context/AuthContext";
import { getRegionLevelFromCode, getRegionLevelLabel } from "@/lib/utils";

export function useRegionScope() {
  const { role, regionCode } = useAuth();

  return useMemo(() => {
    const level = role === "ADMIN" ? getRegionLevelFromCode(regionCode) : null;
    const isCentral = level === 1;
    const isProvince = level === 2;
    const isCity = level === 3;

    const canAccessRegion = (targetCode) => {
      if (!targetCode || role !== "ADMIN") return false;
      if (isCentral) return true;
      if (isProvince) {
        return (
          targetCode === regionCode || targetCode.startsWith(`${regionCode}.`)
        );
      }
      return targetCode === regionCode;
    };

    const isExactOwnRegion = (targetCode) => {
      return (
        role === "ADMIN" && Boolean(regionCode) && targetCode === regionCode
      );
    };

    return {
      regionCode,
      level,
      levelLabel: getRegionLevelLabel(level),
      isCentral,
      isProvince,
      isCity,
      canManageAdmins: level === 1 || level === 2,
      canManageIkk: level === 1,
      canAccessRegion,
      isExactOwnRegion,
    };
  }, [role, regionCode]);
}
