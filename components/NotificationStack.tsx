"use client";

import { useEffect } from "react";
import { CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { NotificationFipa, useDonnees } from "@/contexts/DonneesContext";

const styles: Record<NotificationFipa["type"], { container: string; icon: string }> = {
  success: { container: "border-emerald-200 bg-emerald-50 text-emerald-900", icon: "text-emerald-600" },
  info: { container: "border-blue-200 bg-blue-50 text-blue-900", icon: "text-blue-600" },
  warning: { container: "border-amber-200 bg-amber-50 text-amber-900", icon: "text-amber-600" },
  error: { container: "border-red-200 bg-red-50 text-red-900", icon: "text-red-600" },
};

function IconNotification({ type }: { type: NotificationFipa["type"] }) {
  if (type === "success") return <CheckCircle2 className="h-5 w-5" />;
  if (type === "warning") return <TriangleAlert className="h-5 w-5" />;
  return <Info className="h-5 w-5" />;
}

export default function NotificationStack() {
  const { notifications, fermerNotification } = useDonnees();

  useEffect(() => {
    const timers = notifications.map((notification) => window.setTimeout(
      () => fermerNotification(notification.id),
      5000,
    ));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [notifications]);

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-3" aria-live="polite" aria-atomic="true">
      {notifications.map((notification) => {
        const style = styles[notification.type];
        return (
          <div
            key={notification.id}
            className={`pointer-events-auto fipa-card-enter flex items-start gap-3 rounded-[18px] border p-4 shadow-lg backdrop-blur-sm ${style.container}`}
            role="status"
          >
            <span className={`mt-0.5 shrink-0 ${style.icon}`}><IconNotification type={notification.type} /></span>
            <p className="flex-1 text-sm font-semibold leading-5">{notification.message}</p>
            <button
              type="button"
              onClick={() => fermerNotification(notification.id)}
              className="shrink-0 rounded-full p-1 text-red-600 transition-colors hover:bg-red-100 hover:text-red-800"
              aria-label="Fermer la notification"
              title="Fermer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
