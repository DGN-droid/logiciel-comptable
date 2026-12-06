"use client";

import { useEffect, useState } from "react";
import { Ban, Clock3, FileArchive, FileText, HardDrive, Power, RefreshCw, ShieldCheck, Trash2, UserCog, UserX, Users } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useDonnees } from "@/contexts/DonneesContext";
import { useUserAccess } from "@/lib/auth/use-user-access";

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  isActive: boolean;
  canDeleteHistory: boolean;
  lastSeenAt: string | null;
  createdAt: string;
}

interface HistorySummary {
  totalEntries: number;
  documentCount: number;
  storage: {
    availableBytes: number;
    availablePercent: number;
    databaseBytes: number;
    historyBytes: number;
    limitBytes: number;
    percent: number;
  };
}

function statusLabel(status: string) {
  return { active: "Actif", disabled: "Désactivé", banned: "Banni" }[status] ?? status;
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(0, Math.round(bytes / 1024))} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} Go`;
}

function storageLevel(percent: number) {
  if (percent >= 80) return { label: "Critique", badge: "bg-red-50 text-red-700", bar: "bg-red-500" };
  if (percent >= 50) return { label: "Niveau moyen", badge: "bg-orange-50 text-orange-700", bar: "bg-orange-500" };
  return { label: "Bon niveau", badge: "bg-emerald-50 text-[#1c6943]", bar: "bg-[#1c6943]" };
}

export default function AdministrationPage() {
  const { isAdmin, isLoading: accessLoading } = useUserAccess();
  const { entreprises, notifier } = useDonnees();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [connectedCount, setConnectedCount] = useState(0);
  const [history, setHistory] = useState<HistorySummary>({
    totalEntries: 0,
    documentCount: 0,
    storage: { availableBytes: 0, availablePercent: 0, databaseBytes: 0, historyBytes: 0, limitBytes: 0, percent: 0 },
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<{ title: string; message: string; confirmLabel: string; action: () => Promise<void> } | null>(null);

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
      if (!historyResponse.ok) throw new Error(historyPayload.error || "Les statistiques de stockage sont indisponibles.");

      setUsers(usersPayload.users ?? []);
      setConnectedCount(usersPayload.connectedCount ?? 0);
      setHistory({
        totalEntries: historyPayload.totalEntries ?? 0,
        documentCount: historyPayload.documentCount ?? 0,
        storage: historyPayload.storage ?? { availableBytes: 0, availablePercent: 0, databaseBytes: 0, historyBytes: 0, limitBytes: 0, percent: 0 },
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
      if (isAdmin) void loadDashboard();
      else if (!accessLoading) setIsLoading(false);
    }, 0);
    const refreshTimer = window.setInterval(() => {
      if (isAdmin) void loadDashboard();
    }, 30_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(refreshTimer);
    };
  }, [isAdmin, accessLoading]);

  const appliquerChangementStatut = async (userId: string, action: "activate" | "disable" | "ban") => {
    const label = action === "activate" ? "réactiver" : action === "disable" ? "désactiver" : "bannir";
    const response = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, action }),
    });
    if (response.ok) {
      notifier(`Compte ${label === "bannir" ? "banni" : label === "désactiver" ? "désactivé" : "réactivé"}.`, label === "bannir" ? "warning" : "success");
      await loadDashboard();
    }
    else {
      const payload = await response.json().catch(() => null);
      setError(payload?.error ?? "Le compte n'a pas pu être modifié.");
    }
  };

  const changeStatus = (userId: string, action: "activate" | "disable" | "ban") => {
    const label = action === "activate" ? "réactiver" : action === "disable" ? "désactiver" : "bannir";
    askConfirmation(
      `${label.charAt(0).toUpperCase()}${label.slice(1)} le compte`,
      `Cette action sera visible immédiatement par l’utilisateur concerné. Voulez-vous continuer ?`,
      label.charAt(0).toUpperCase() + label.slice(1),
      async () => appliquerChangementStatut(userId, action),
    );
  };

  const appliquerPermissionHistorique = async (userId: string, canDeleteHistory: boolean) => {
    const response = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, action: canDeleteHistory ? "revoke-history-delete" : "grant-history-delete" }),
    });
    if (response.ok) {
      notifier(canDeleteHistory ? "Droit de suppression retiré pour cet utilisateur." : "Droit de suppression accordé à cet utilisateur.", "success");
      await loadDashboard();
    }
    else {
      const payload = await response.json().catch(() => null);
      setError(payload?.error ?? "La permission de suppression n'a pas pu être modifiée.");
    }
  };

  const changeHistoryPermission = (userId: string, canDeleteHistory: boolean) => {
    askConfirmation(
      canDeleteHistory ? "Retirer le droit de suppression" : "Autoriser la suppression",
      canDeleteHistory ? "Cet utilisateur pourra toujours consulter l’historique, mais ne pourra plus supprimer ses exports." : "Cet utilisateur pourra supprimer ses propres exports historiques.",
      canDeleteHistory ? "Retirer le droit" : "Autoriser",
      async () => appliquerPermissionHistorique(userId, canDeleteHistory),
    );
  };

  const askConfirmation = (title: string, message: string, confirmLabel: string, action: () => Promise<void>) => {
    setConfirmation({ title, message, confirmLabel, action });
  };

  if (!accessLoading && !isAdmin) {
    return <div className="m-8 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm font-medium text-red-700">Cette page est réservée à l’administrateur.</div>;
  }

  const metrics = [
    { label: "Entreprises enregistrées", value: entreprises.length, detail: "Entreprises actuellement chargées", icon: FileArchive, color: "text-[#264387]" },
    { label: "Utilisateurs connectés", value: connectedCount, detail: "Actifs dans les 15 dernières minutes", icon: Users, color: "text-[#1c6943]" },
    { label: "Documents suivis", value: history.documentCount, detail: "Périodes présentes dans l’historique", icon: FileArchive, color: "text-[#264387]" },
    { label: "Fichiers générés", value: history.totalEntries, detail: "Exports conservés dans l’historique", icon: FileText, color: "text-[#264387]" },
    { label: "Stockage disponible", value: `${history.storage.availablePercent.toFixed(1)} %`, detail: `${formatBytes(history.storage.availableBytes)} encore disponibles`, icon: HardDrive, color: "text-[#1c6943]" },
  ];
  const storage = storageLevel(history.storage.percent);

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-7 p-6 md:p-8">
      <header className="flex flex-col gap-4 border-b border-gray-200/60 pb-6 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-3 text-[#264387]"><UserCog className="h-7 w-7 text-[#1c6943]" /><h1 className="text-2xl font-bold tracking-tight">Administration</h1></div>
          <p className="mt-1 text-sm font-medium text-gray-600">Pilotage des comptes, des permissions et de l’activité documentaire.</p>
        </div>
        <button type="button" onClick={() => void loadDashboard()} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-[#264387] shadow-sm hover:bg-gray-50"><RefreshCw className="h-4 w-4" />Actualiser</button>
      </header>

      {error && <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-700">{error}</div>}

      <section className="grid gap-5 sm:grid-cols-2 xl:grid-cols-5" aria-label="Indicateurs d’administration">
        {metrics.map(({ label, value, detail, icon: Icon, color }) => (
          <article key={label} className="fipa-card-enter rounded-[28px] border border-gray-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-3"><p className="text-xs font-bold uppercase tracking-wider text-gray-500">{label}</p><Icon className={`h-5 w-5 ${color}`} /></div>
            <p className={`mt-3 text-3xl font-bold ${color}`}>{isLoading ? "—" : value}</p>
            <p className="mt-2 text-xs text-gray-500">{detail}</p>
          </article>
        ))}
      </section>

      <section className="fipa-card-enter rounded-[28px] border border-gray-100 bg-white p-6 shadow-sm" aria-label="Suivi du stockage">
        <div className="flex flex-col gap-2 border-b border-gray-100 pb-5 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">Suivi de l’espace de stockage</h2>
            <p className="mt-1 text-xs text-gray-500">Les zones utilisées et prises en compte sont visibles avant toute suppression.</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${storage.badge}`}>{isLoading ? "—" : `${storage.label} · ${history.storage.availablePercent.toFixed(1)} % disponible`}</span>
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-[1.5fr_1fr] lg:items-center">
          <div>
            <div className="mb-2 flex items-center justify-between gap-4 text-xs font-semibold text-gray-500">
              <span>Espace utilisé : {isLoading ? "—" : formatBytes(history.storage.databaseBytes)}</span>
              <span>Quota : {isLoading ? "—" : formatBytes(history.storage.limitBytes)}</span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-gray-100" aria-label="Progression du stockage">
              <div className={`h-full rounded-full transition-all duration-500 ${storage.bar}`} style={{ width: `${isLoading ? 0 : Math.min(100, history.storage.percent)}%` }} />
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-gray-50 px-4 py-3"><p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Base de données</p><p className="mt-1 font-bold text-gray-900">{isLoading ? "—" : formatBytes(history.storage.databaseBytes)}</p></div>
              <div className="rounded-2xl bg-gray-50 px-4 py-3"><p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Fichiers suivis</p><p className="mt-1 font-bold text-gray-900">{isLoading ? "—" : formatBytes(history.storage.historyBytes)}</p></div>
              <div className="rounded-2xl bg-emerald-50 px-4 py-3"><p className="text-[11px] font-bold uppercase tracking-wider text-[#1c6943]">Disponible</p><p className="mt-1 font-bold text-[#1c6943]">{isLoading ? "—" : formatBytes(history.storage.availableBytes)}</p></div>
            </div>
          </div>
          <div className="rounded-2xl border border-blue-100 bg-blue-50/70 p-4 text-sm text-[#264387]">
            <p className="font-bold">À propos de ce suivi</p>
            <p className="mt-2 text-xs leading-5">La jauge mesure l’espace occupé par la base de données. Les fichiers déjà téléchargés sur un ordinateur ne sont pas comptabilisés et ne peuvent pas être supprimés à distance.</p>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-[28px] border border-gray-100 bg-white shadow-sm">
        <div className="flex flex-col gap-2 border-b border-gray-100 px-6 py-5 md:flex-row md:items-center md:justify-between">
          <div><h2 className="font-semibold text-gray-900">Gestion des utilisateurs</h2><p className="mt-1 text-xs text-gray-500">Activez, désactivez ou bannissez un compte selon les permissions accordées.</p><p className="mt-1 flex items-center gap-1.5 text-xs text-gray-500"><Trash2 className="h-3.5 w-3.5" />Par défaut, les utilisateurs peuvent consulter l&apos;historique, mais pas supprimer les exports.</p></div>
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-500"><ShieldCheck className="h-4 w-4 text-[#1c6943]" />Accès administrateur protégé</div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse text-left text-sm">
            <thead><tr className="bg-gray-50 text-[11px] font-bold uppercase tracking-wider text-gray-500"><th className="px-6 py-4">Utilisateur</th><th className="px-4 py-4">Rôle</th><th className="px-4 py-4">Statut</th><th className="px-4 py-4">Suppression des historiques</th><th className="px-4 py-4">Dernière activité</th><th className="px-4 py-4">Créé le</th><th className="px-6 py-4 text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading && <tr><td colSpan={7} className="px-6 py-12 text-center text-gray-500">Chargement des comptes…</td></tr>}
              {!isLoading && users.length === 0 && <tr><td colSpan={7} className="px-6 py-12 text-center text-gray-500">Aucun compte utilisateur trouvé.</td></tr>}
              {users.map((user) => <tr key={user.id} className="fipa-list-row"><td className="px-6 py-4"><p className="font-semibold text-gray-900">{user.name}</p><p className="text-xs text-gray-500">{user.email}</p></td><td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${user.role === "admin" ? "bg-blue-50 text-[#264387]" : "bg-gray-100 text-gray-700"}`}>{user.role === "admin" ? "Administrateur" : "Utilisateur"}</span></td><td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${user.status === "active" ? "bg-emerald-50 text-[#1c6943]" : user.status === "banned" ? "bg-red-50 text-red-700" : "bg-orange-50 text-orange-700"}`}>{statusLabel(user.status)}</span></td><td className="px-4 py-4">{user.role === "admin" ? <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-[#264387]">Complet</span> : <button type="button" onClick={() => void changeHistoryPermission(user.id, user.canDeleteHistory)} className={`rounded-full px-2.5 py-1 text-xs font-bold transition hover:-translate-y-0.5 ${user.canDeleteHistory ? "bg-emerald-50 text-[#1c6943]" : "bg-gray-100 text-gray-600"}`}>{user.canDeleteHistory ? "Suppression autorisée" : "Suppression désactivée"}</button>}</td><td className="px-4 py-4 text-gray-600">{user.lastSeenAt ? <span className="flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5" />{new Date(user.lastSeenAt).toLocaleString("fr-FR")}</span> : "Jamais"}</td><td className="px-4 py-4 text-gray-600">{new Date(user.createdAt).toLocaleDateString("fr-FR")}</td><td className="px-6 py-4"><div className="flex justify-end gap-2">{user.status !== "active" && <button type="button" onClick={() => void changeStatus(user.id, "activate")} className="rounded-xl p-2 text-[#1c6943] hover:bg-emerald-50" title="Activer"><Power className="h-4 w-4" /></button>}{user.status === "active" && user.role !== "admin" && <button type="button" onClick={() => void changeStatus(user.id, "disable")} className="rounded-xl p-2 text-orange-600 hover:bg-orange-50" title="Désactiver"><UserX className="h-4 w-4" /></button>}{user.status !== "banned" && user.role !== "admin" && <button type="button" onClick={() => void changeStatus(user.id, "ban")} className="rounded-xl p-2 text-red-600 hover:bg-red-50" title="Bannir"><Ban className="h-4 w-4" /></button>}</div></td></tr>)}
            </tbody>
          </table>
        </div>
      </section>
      <ConfirmDialog
        open={Boolean(confirmation)}
        title={confirmation?.title ?? "Confirmation"}
        message={confirmation?.message ?? "Confirmez-vous cette action ?"}
        confirmLabel={confirmation?.confirmLabel}
        onCancel={() => setConfirmation(null)}
        onConfirm={() => {
          const action = confirmation?.action;
          setConfirmation(null);
          if (action) void action();
        }}
      />
    </div>
  );
}
