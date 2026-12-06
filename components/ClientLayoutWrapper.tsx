"use client";

import { useState, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import NotificationStack from "@/components/NotificationStack";
import ConnectionStatusOverlay from "@/components/ConnectionStatusOverlay";
import { useDonnees } from "@/contexts/DonneesContext";
import { useUserAccess } from "@/lib/auth/use-user-access";

export default function ClientLayoutWrapper({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const { notifier } = useDonnees();
  const { isActive, isAdmin, isLoading: accessLoading, accessState } = useUserAccess();
  const connectionNotificationShown = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const saved = localStorage.getItem("fipa_sidebar_collapsed");
      if (saved !== null) setIsCollapsed(JSON.parse(saved));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!accessLoading && isActive && !connectionNotificationShown.current) {
      connectionNotificationShown.current = true;
      notifier(
        isAdmin ? "Connexion administrateur réussie." : "Connexion réussie. Bienvenue dans votre espace.",
        "success",
      );
    }
  }, [accessLoading, isActive, isAdmin, notifier]);

  useEffect(() => {
    if (!accessLoading && accessState === "inactive" && !pathname.startsWith("/auth")) {
      router.replace("/auth/sign-in?account=disabled");
    }
  }, [accessLoading, accessState, pathname, router]);

  const handleToggle = () => {
    const nextState = !isCollapsed;
    setIsCollapsed(nextState);
    localStorage.setItem("fipa_sidebar_collapsed", JSON.stringify(nextState));
  };

  if (pathname.startsWith("/auth")) {
    return (
      <>
        {children}
        <ConnectionStatusOverlay />
        <NotificationStack />
      </>
    );
  }

  return (
    <>
      <Sidebar isCollapsed={isCollapsed} onToggle={handleToggle} />
      <main
        className={`flex-1 transition-all duration-300 min-h-screen bg-gray-50 flex flex-col ${
          isCollapsed ? "ml-[72px]" : "ml-[260px]"
        }`}
      >
        {children}
      </main>
      <ConnectionStatusOverlay />
      <NotificationStack />
    </>
  );
}
