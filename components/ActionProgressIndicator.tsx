"use client";

import { useEffect, useRef, useState } from "react";
import { BarChart3, CircleDollarSign, FileSpreadsheet } from "lucide-react";
import { usePathname } from "next/navigation";

const DELAI_AFFICHAGE = 220;
const DELAI_SECURITE = 10000;

function estUneActionInteractive(element: HTMLElement) {
  if (element.closest("[data-no-action-loading='true']")) return false;
  if (element.closest("[aria-expanded], [role='switch'], [aria-pressed]")) return false;
  if (element.closest("button[aria-label*='Fermer'], button[aria-label*='Thème']")) return false;
  return true;
}

export default function ActionProgressIndicator() {
  const pathname = usePathname();
  const previousPathname = useRef(pathname);
  const [visible, setVisible] = useState(false);
  const showTimer = useRef<number | null>(null);
  const hideTimer = useRef<number | null>(null);

  useEffect(() => {
    const clearTimers = () => {
      if (showTimer.current !== null) window.clearTimeout(showTimer.current);
      if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
      showTimer.current = null;
      hideTimer.current = null;
    };

    const finish = () => {
      clearTimers();
      setVisible(false);
    };

    const start = () => {
      clearTimers();
      showTimer.current = window.setTimeout(() => setVisible(true), DELAI_AFFICHAGE);
      hideTimer.current = window.setTimeout(finish, DELAI_SECURITE);
    };

    const handleClick = (event: MouseEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const interactive = target?.closest("a[href], button") as HTMLElement | null;
      if (!interactive || interactive.hasAttribute("disabled") || interactive.getAttribute("aria-disabled") === "true") return;
      if (!estUneActionInteractive(interactive)) return;
      if (interactive.matches("a[href]")) {
        const href = interactive.getAttribute("href") ?? "";
        if (!href.startsWith("/") || href.startsWith("//") || href === pathname) return;
      } else if (interactive.matches("button")) {
        const buttonText = `${interactive.textContent ?? ""} ${interactive.getAttribute("aria-label") ?? ""} ${interactive.getAttribute("title") ?? ""}`.toLowerCase();
        const isSubmit = interactive.getAttribute("type") === "submit";
        const isMarkedAction = interactive.getAttribute("data-action-loading") === "true";
        const looksLikeProcessing = /enregistrer|actualiser|exporter|importer|créer|supprimer|désactiver|activer|bannir|clôturer|restaurer|télécharger|synchroniser|valider/.test(buttonText);
        if (!isSubmit && !isMarkedAction && !looksLikeProcessing) return;
      }
      window.dispatchEvent(new Event("fipa:data-refresh"));
      start();
    };

    const handleSubmit = () => {
      window.dispatchEvent(new Event("fipa:data-refresh"));
      start();
    };
    const handleStart = () => start();
    const handleEnd = () => finish();

    document.addEventListener("click", handleClick, true);
    document.addEventListener("submit", handleSubmit, true);
    window.addEventListener("fipa:action-start", handleStart);
    window.addEventListener("fipa:action-end", handleEnd);
    window.addEventListener("fipa:navigation", handleStart);

    return () => {
      document.removeEventListener("click", handleClick, true);
      document.removeEventListener("submit", handleSubmit, true);
      window.removeEventListener("fipa:action-start", handleStart);
      window.removeEventListener("fipa:action-end", handleEnd);
      window.removeEventListener("fipa:navigation", handleStart);
      clearTimers();
    };
  }, [pathname]);

  useEffect(() => {
    if (previousPathname.current !== pathname) {
      previousPathname.current = pathname;
      setVisible(false);
    }
  }, [pathname]);

  if (!visible) return null;

  return (
    <div className="fipa-action-progress" role="status" aria-live="polite" aria-label="Traitement en cours">
      <div className="fipa-action-progress-visual" aria-hidden="true">
        <div className="fipa-action-progress-orbit fipa-action-progress-orbit-one"><span>12 h</span></div>
        <div className="fipa-action-progress-orbit fipa-action-progress-orbit-two"><span>50 %</span></div>
        <div className="fipa-action-progress-orbit fipa-action-progress-orbit-three"><span>FCFA</span></div>
        <div className="fipa-action-progress-core"><BarChart3 className="h-5 w-5" /></div>
        <CircleDollarSign className="fipa-action-progress-icon fipa-action-progress-icon-money h-3.5 w-3.5" />
        <FileSpreadsheet className="fipa-action-progress-icon fipa-action-progress-icon-file h-3.5 w-3.5" />
      </div>
      <div>
        <p className="text-xs font-bold text-slate-800">Traitement en cours</p>
        <p className="mt-0.5 text-[11px] text-slate-500">Les données sont en préparation…</p>
      </div>
    </div>
  );
}
