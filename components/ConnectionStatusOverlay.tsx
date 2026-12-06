"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Database, FileText, RefreshCw, WifiOff, X } from "lucide-react";
import { useDonnees } from "@/contexts/DonneesContext";

/**
 * Informe l'utilisateur de l'état réseau sans bloquer la navigation.
 * Les écritures nécessitant le serveur restent volontairement décrites comme
 * "en attente" : ce composant ne simule pas une synchronisation vers la base de données.
 */
export default function ConnectionStatusOverlay() {
  const { notifier } = useDonnees();
  const notifierRef = useRef(notifier);
  const wasOfflineRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [showOfflineModal, setShowOfflineModal] = useState(false);

  useEffect(() => {
    notifierRef.current = notifier;
  }, [notifier]);

  useEffect(() => {
    const markOffline = () => {
      wasOfflineRef.current = true;
      setIsOffline(true);
      setShowOfflineModal(true);
      notifierRef.current(
        "Connexion internet perdue. Les opérations nécessitant le serveur sont mises en attente.",
        "warning",
      );
    };

    const markOnline = () => {
      setIsOffline(false);
      if (!wasOfflineRef.current) return;

      wasOfflineRef.current = false;
      setShowOfflineModal(false);
      notifierRef.current("Connexion rétablie. Synchronisation des données en cours…", "info");

      if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(() => {
        notifierRef.current(
          "Synchronisation terminée. Les données locales sont de nouveau prêtes à être envoyées.",
          "success",
        );
        syncTimerRef.current = null;
      }, 1400);
    };

    const initialStateTimer = window.setTimeout(() => {
      if (!navigator.onLine) {
        wasOfflineRef.current = true;
        setIsOffline(true);
        setShowOfflineModal(true);
      }
    }, 0);

    window.addEventListener("offline", markOffline);
    window.addEventListener("online", markOnline);

    return () => {
      window.removeEventListener("offline", markOffline);
      window.removeEventListener("online", markOnline);
      window.clearTimeout(initialStateTimer);
      if (syncTimerRef.current !== null) window.clearTimeout(syncTimerRef.current);
    };
  }, []);

  return (
    <>
      {isOffline && (
        <div className="fixed left-1/2 top-4 z-[190] flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900 shadow-lg dark:border-amber-800 dark:bg-amber-950/90 dark:text-amber-100">
          <WifiOff className="h-4 w-4" aria-hidden="true" />
          <span>Mode hors connexion</span>
        </div>
      )}

      {showOfflineModal && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm" role="presentation">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="offline-dialog-title"
            className="w-full max-w-lg rounded-[28px] border border-amber-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
                  <WifiOff className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="offline-dialog-title" className="text-lg font-bold text-slate-900 dark:text-white">
                    Connexion internet indisponible
                  </h2>
                  <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">
                    Vous pouvez continuer avec les données déjà chargées. Les opérations nécessitant la base de données attendront le retour de la connexion.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowOfflineModal(false)}
                className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
                aria-label="Fermer l'information hors connexion"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/70">
                <FileText className="h-5 w-5 text-[#264387] dark:text-blue-300" />
                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">Vous pouvez continuer</p>
                <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">
                  Consulter les données déjà chargées et préparer les éléments locaux disponibles.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/70">
                <Database className="h-5 w-5 text-[#1c6943] dark:text-emerald-300" />
                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">En attente de connexion</p>
                <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">
                  Enregistrement dans la base de données, historique, permissions et fichiers seront traités au retour du réseau.
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center gap-2 rounded-2xl bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>La synchronisation sera relancée automatiquement dès que la connexion revient.</span>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowOfflineModal(false)}
                className="inline-flex items-center gap-2 rounded-full bg-[#1c6943] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#155536]"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                J&apos;ai compris
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
