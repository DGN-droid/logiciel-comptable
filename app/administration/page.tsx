"use client";

import { useEffect, useState } from "react";
import { FileArchive, FileText, RefreshCw, UserCheck, UserCog, UserX } from "lucide-react";
import { useDonnees } from "@/contexts/DonneesContext";
import { useUserAccess } from "@/lib/auth/use-user-access";

interface DashboardSummary {
  connectedCount: number;
  presentCount: number;
  internalAbsenceCount: number;
  internalUserCount: number;
  absentUsers: Array<{ id: string; name: string; email: string }>;
  documentCount: number;
  totalEntries: number;
}

export default function AdministrationPage() {
  const { isAdmin, hasAdminPermission, isLoading: accessLoading } = useUserAccess();
  const { entreprises } = useDonnees();
  const [summary, setSummary] = useState<DashboardSummary>({ connectedCount: 0, presentCount: 0, internalAbsenceCount: 0, internalUserCount: 0, absentUsers: [], documentCount: 0, totalEntries: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = async () => {
    setIsLoading(true);
    setError("");
    try {
      const [usersResponse, historyResponse] = await Promise.all([
        fetch("/api/admin/users"),
        fetch("/api/historique"),
      ]);
      const usersPayload = await usersResponse.json();
      const historyPayload = await historyResponse.json();
      if (!usersResponse.ok) throw new Error(usersPayload.error || "Accès administrateur refusé.");
      if (!historyResponse.ok) throw new Error(historyPayload.error || "L’historique est momentanément indisponible.");

      setSummary({
        connectedCount: usersPayload.connectedCount ?? 0,
        presentCount: usersPayload.presentCount ?? 0,
        internalAbsenceCount: usersPayload.internalAbsenceCount ?? 0,
        internalUserCount: usersPayload.internalUserCount ?? 0,
        absentUsers: usersPayload.absentUsers ?? [],
        documentCount: historyPayload.documentCount ?? 0,
        totalEntries: historyPayload.totalEntries ?? 0,
      });
    } catch (loadError) {
      const isNetworkError = loadError instanceof TypeError && /fetch|network/i.test(loadError.message);
      setError(isNetworkError ? "Cet espace nécessite le rétablissement de la connexion internet." : loadError instanceof Error ? loadError.message : "Impossible de charger le tableau de bord.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (isAdmin && hasAdminPermission("dashboard")) void loadDashboard();
      else if (!accessLoading) setIsLoading(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isAdmin, accessLoading, hasAdminPermission]);

  if (!accessLoading && (!isAdmin || !hasAdminPermission("dashboard"))) {
    return <div className="m-8 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm font-medium text-red-700">Cette page est réservée à l’administrateur.</div>;
  }

  const metrics = [
    { label: "Entreprises enregistrées", value: entreprises.length, detail: "Entreprises actuellement accessibles", icon: FileArchive, color: "text-[#264387]" },
    { label: "Présents aujourd'hui", value: summary.presentCount, detail: `${summary.connectedCount} actuellement connecté${summary.connectedCount > 1 ? "s" : ""}`, icon: UserCheck, color: "text-[#1c6943]" },
    { label: "Absences internes", value: summary.internalAbsenceCount, detail: `${summary.internalAbsenceCount} absent${summary.internalAbsenceCount > 1 ? "s" : ""} sur ${summary.internalUserCount} utilisateur${summary.internalUserCount > 1 ? "s" : ""}`, icon: UserX, color: "text-red-600", names: summary.absentUsers.map((user) => user.name) },
    { label: "Documents suivis", value: summary.documentCount, detail: "Périodes présentes dans l’historique", icon: FileArchive, color: "text-[#264387]" },
    { label: "Fichiers générés", value: summary.totalEntries, detail: "Exports conservés dans l’historique", icon: FileText, color: "text-[#1c6943]" },
  ];

  return (
    <div className="mx-auto flex w-full max-w-[1300px] flex-col gap-7 p-6 md:p-8">
      <header className="flex flex-col gap-4 border-b border-gray-200/60 pb-6 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-3 text-[#264387]"><UserCog className="h-7 w-7 text-[#1c6943]" /><h1 className="text-2xl font-bold tracking-tight">Administration</h1></div>
          <p className="mt-1 text-sm font-medium text-gray-600">Vue synthétique de l’activité de la plateforme.</p>
        </div>
        <button type="button" onClick={() => void loadDashboard()} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-[#264387] shadow-sm transition hover:-translate-y-0.5 hover:bg-gray-50 hover:shadow-md"><RefreshCw className="h-4 w-4" />Actualiser</button>
      </header>

      {error && <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-700">{error}</div>}

      <section className="grid gap-5 sm:grid-cols-2 xl:grid-cols-5" aria-label="Indicateurs d’administration">
        {metrics.map(({ label, value, detail, icon: Icon, color, names }) => (
          <article key={label} className="fipa-card-enter rounded-[28px] border border-gray-100 bg-white p-5 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-md">
            <div className="flex items-center justify-between gap-3"><p className="text-xs font-bold uppercase tracking-wider text-gray-500">{label}</p><Icon className={`h-5 w-5 ${color}`} /></div>
            <p className={`mt-3 text-3xl font-bold ${color}`}>{isLoading ? "—" : value}</p>
            <p className="mt-2 text-xs text-gray-500">{detail}</p>
            {names && names.length > 0 && <p className="mt-2 line-clamp-2 text-xs font-semibold text-red-700" title={names.join(", ")}>Absents : {names.join(", ")}</p>}
            {names && names.length === 0 && <p className="mt-2 text-xs font-semibold text-emerald-700">Aucun absent aujourd’hui</p>}
          </article>
        ))}
      </section>

      <section className="fipa-card-enter rounded-[28px] border border-gray-100 bg-white p-7 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="rounded-2xl bg-emerald-50 p-3 text-[#1c6943]"><UserCog className="h-6 w-6" /></div>
          <div>
            <h2 className="font-semibold text-gray-900">Gestion séparée</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-gray-600">La gestion des comptes, des permissions et des affectations d’entreprises se trouve dans l’espace Utilisateurs de la sidebar.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
