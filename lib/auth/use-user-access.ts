"use client";

import { useEffect, useState } from "react";
import type { AccessRole } from "@/lib/auth/access";

export type AccessCheckState = "loading" | "active" | "inactive" | "unavailable";

export function useUserAccess() {
  const [role, setRole] = useState<AccessRole | null>(null);
  const [isActive, setIsActive] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [accessState, setAccessState] = useState<AccessCheckState>("loading");

  useEffect(() => {
    let cancelled = false;

    const refreshAccess = () => {
      fetch("/api/access/me")
        .then(async (response) => {
          if (!response.ok) {
            if (!cancelled) {
              setAccessState("unavailable");
              setIsLoading(false);
            }
            return null;
          }
          return response.json();
        })
        .then((payload) => {
          if (!cancelled && payload) {
            setRole(payload?.access?.role ?? null);
            const active = Boolean(payload?.access?.isActive);
            setIsActive(active);
            setAccessState(active ? "active" : "inactive");
            setIsLoading(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            // Une erreur réseau ou serveur ne signifie pas que le compte est désactivé.
            // Le proxy et les API restent les protections d'autorité côté serveur.
            setAccessState("unavailable");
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

  return { role, isActive, isAdmin: role === "admin" && isActive, isLoading, accessState };
}
