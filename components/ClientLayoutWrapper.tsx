"use client";

import { useState, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import NotificationStack from "@/components/NotificationStack";
import ConnectionStatusOverlay from "@/components/ConnectionStatusOverlay";
import ActionProgressIndicator from "@/components/ActionProgressIndicator";
import DataRefreshMotion from "@/components/DataRefreshMotion";
import { useDonnees } from "@/contexts/DonneesContext";
import { useUserAccess } from "@/lib/auth/use-user-access";
import {
  configurerStockageLocal,
  obtenirEtatStockageLocal,
  NOM_DOSSIER_STOCKAGE_LOCAL,
  type StockageLocalEtat,
} from "@/lib/stockage-local";
import { FolderOpen, HardDrive, Loader2, X } from "lucide-react";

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
  const [stockageEtat, setStockageEtat] = useState<StockageLocalEtat | null>(null);
  const [nomDossier, setNomDossier] = useState(NOM_DOSSIER_STOCKAGE_LOCAL);
  const [configurationEnCours, setConfigurationEnCours] = useState(false);
  const [erreurStockage, setErreurStockage] = useState("");
  const [demandeStockageFermee, setDemandeStockageFermee] = useState(false);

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
    let ignore = false;
    if (accessLoading || !isActive || pathname.startsWith("/auth")) return undefined;
    void obtenirEtatStockageLocal().then((etat) => {
      if (!ignore) setStockageEtat(etat);
    });
    return () => {
      ignore = true;
    };
  }, [accessLoading, isActive, pathname]);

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

  const configurerDossierLocal = async () => {
    setConfigurationEnCours(true);
    setErreurStockage("");
    try {
      const nom = await configurerStockageLocal(nomDossier);
      setNomDossier(nom);
      setStockageEtat("configure");
      setDemandeStockageFermee(false);
      notifier(`Le dossier local « ${nom} » est prêt.`, "success");
    } catch (error) {
      setErreurStockage(error instanceof Error ? error.message : "Le dossier local n'a pas pu être configuré.");
    } finally {
      setConfigurationEnCours(false);
    }
  };

  if (pathname.startsWith("/auth")) {
    return (
      <>
        {children}
        <ActionProgressIndicator />
        <DataRefreshMotion />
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
      {isActive && stockageEtat && stockageEtat !== "configure" && !demandeStockageFermee && (
        <div className="fixed inset-0 z-[230] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm" role="presentation">
          <section className="w-full max-w-xl rounded-[28px] border border-emerald-200 bg-white p-6 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="stockage-local-title">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-[#1c6943]">
                  <HardDrive className="h-6 w-6" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="stockage-local-title" className="text-lg font-bold text-slate-900">Préparer le stockage des fichiers</h2>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    Autorisez un dossier sur cet ordinateur pour conserver une copie des fichiers importés et générés, en plus de leur historique dans la base de données.
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setDemandeStockageFermee(true)} className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Fermer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <label className="mt-5 block text-sm font-semibold text-slate-700">
              Nom du dossier local
              <input value={nomDossier} onChange={(event) => setNomDossier(event.target.value)} maxLength={80} className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none ring-emerald-200 focus:ring-4" />
            </label>
            <p className="mt-2 text-xs leading-5 text-slate-500">Après avoir cliqué sur « Autoriser », choisissez l’emplacement parent. Le dossier sera créé automatiquement avec ce nom.</p>
            {stockageEtat === "non_supporte" && <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Ce navigateur ne permet pas cette autorisation. Utilisez Chrome ou Edge sur localhost ou sur l’adresse HTTPS de la plateforme.</p>}
            {erreurStockage && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{erreurStockage}</p>}

            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button type="button" onClick={() => setDemandeStockageFermee(true)} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Continuer sans maintenant</button>
              <button type="button" onClick={() => void configurerDossierLocal()} disabled={configurationEnCours || stockageEtat === "non_supporte"} className="inline-flex items-center gap-2 rounded-xl bg-[#1c6943] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#155536] disabled:cursor-wait disabled:opacity-60">
                {configurationEnCours ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderOpen className="h-4 w-4" />}
                Autoriser le dossier
              </button>
            </div>
          </section>
        </div>
      )}
      <ConnectionStatusOverlay />
      <ActionProgressIndicator />
      <DataRefreshMotion />
      <NotificationStack />
    </>
  );
}
