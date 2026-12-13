"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AccessRole, AdminAccessLevel } from "@/lib/auth/access";
import type { AdminPermission, AdminPermissions } from "@/lib/auth/permissions";

export type AccessCheckState = "loading" | "active" | "inactive" | "unavailable";

interface AccessUser {
  name: string | null;
  email: string | null;
}

interface AccessContextValue {
  role: AccessRole | null;
  isActive: boolean;
  isAdmin: boolean;
  adminAccessLevel: AdminAccessLevel | null;
  adminPermissions: AdminPermissions | null;
  hasAdminPermission: (permission: AdminPermission) => boolean;
  isPrimaryAdmin: boolean;
  isLoading: boolean;
  accessState: AccessCheckState;
  user: AccessUser | null;
  refreshAccess: () => Promise<void>;
}

const AccessContext = createContext<AccessContextValue | null>(null);

export function UserAccessProvider({ children }: { children: ReactNode }) {
  const [role, setRole] = useState<AccessRole | null>(null);
  const [isActive, setIsActive] = useState(false);
  const [adminAccessLevel, setAdminAccessLevel] = useState<AdminAccessLevel | null>(null);
  const [adminPermissions, setAdminPermissions] = useState<AdminPermissions | null>(null);
  const [isPrimaryAdmin, setIsPrimaryAdmin] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [accessState, setAccessState] = useState<AccessCheckState>("loading");
  const [user, setUser] = useState<AccessUser | null>(null);

  const refreshAccess = async () => {
    try {
      const response = await fetch("/api/access/me", { cache: "no-store" });
      if (!response.ok) {
        setRole(null);
        setUser(null);
        setAdminAccessLevel(null);
        setAdminPermissions(null);
        setIsPrimaryAdmin(false);
        setIsActive(false);
        setAccessState("unavailable");
        setIsLoading(false);
        return;
      }
      const payload = await response.json();
      setRole(payload?.access?.role ?? null);
      setAdminAccessLevel(payload?.access?.adminAccessLevel ?? null);
      setAdminPermissions(payload?.access?.adminPermissions ?? null);
      setIsPrimaryAdmin(Boolean(payload?.access?.isPrimaryAdmin));
      setUser({ name: payload?.user?.name ?? null, email: payload?.user?.email ?? null });
      const active = Boolean(payload?.access?.isActive);
      setIsActive(active);
      setAccessState(active ? "active" : "inactive");
      setIsLoading(false);
    } catch {
      setAccessState("unavailable");
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void refreshAccess();
  }, []);

  const value = useMemo(() => ({
    role,
    isActive,
    isAdmin: role === "admin" && isActive,
    adminAccessLevel,
    adminPermissions,
    hasAdminPermission: (permission: AdminPermission) => Boolean(role === "admin" && isActive && adminPermissions?.[permission]),
    isPrimaryAdmin,
    isLoading,
    accessState,
    user,
    refreshAccess,
  }), [role, isActive, adminAccessLevel, adminPermissions, isPrimaryAdmin, isLoading, accessState, user]);

  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>;
}

export function useUserAccess() {
  const context = useContext(AccessContext);
  if (!context) throw new Error("useUserAccess doit être utilisé dans UserAccessProvider.");
  return context;
}
