"use client";

import { useEffect, useState } from "react";
import type { AccessRole } from "@/lib/auth/access";

export function useUserAccess() {
  const [role, setRole] = useState<AccessRole | null>(null);
  const [isActive, setIsActive] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const refreshAccess = () => {
      fetch("/api/access/me")
        .then((response) => (response.ok ? response.json() : null))
        .then((payload) => {
          if (!cancelled) {
            setRole(payload?.access?.role ?? null);
            setIsActive(payload?.access?.isActive ?? false);
            setIsLoading(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setRole(null);
            setIsActive(false);
            setIsLoading(false);
          }
        });
    };

    refreshAccess();
    const refreshTimer = window.setInterval(refreshAccess, 30_000);

    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
    };
  }, []);

  return { role, isActive, isAdmin: role === "admin" && isActive, isLoading };
}
