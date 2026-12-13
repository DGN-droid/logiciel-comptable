"use client";

import { useEffect, useState } from "react";
import { Ban, Clock3, Power, RefreshCw, ShieldCheck, Trash2, UserCheck, UserX, Users } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import InlineLoadingAnimation from "@/components/InlineLoadingAnimation";
import { useDonnees } from "@/contexts/DonneesContext";
import { useUserAccess } from "@/lib/auth/use-user-access";

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  lastSeenAt: string | null;
  presentToday: boolean;
  createdAt: string;
}

function statusLabel(status: string) {
  return { active: "Actif", disabled: "Désactivé", banned: "Banni" }[status] ?? status;
}

export default function AdministrationUtilisateursPage() {
  const { isAdmin, hasAdminPermission, isLoading: accessLoading } = useUserAccess();
  const { notifier } = useDonnees();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<{ title: string; message: string; confirmLabel: string; action: () => Promise<void> } | null>(null);

  const askConfirmation = (title: string, message: string, confirmLabel: string, action: () => Promise<void>) => setConfirmation({ title, message, confirmLabel, action });

  const loadUsers = async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/users");
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Accès administrateur refusé.");
      setUsers(payload.users ?? []);
    } catch (loadError) {
      const isNetworkError = loadError instanceof TypeError && /fetch|network/i.test(loadError.message);
      setError(isNetworkError ? "Cet espace nécessite le rétablissement de la connexion internet." : loadError instanceof Error ? loadError.message : "Impossible de charger les utilisateurs.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (isAdmin && hasAdminPermission("users_view")) void loadUsers();
      else if (!accessLoading) setIsLoading(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isAdmin, accessLoading, hasAdminPermission]);

  const applyUserAction = async (userId: string, action: "activate" | "disable" | "ban") => {
    const response = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId, action }) });
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      setError(payload?.error ?? "L’action n’a pas pu être appliquée.");
      return;
    }
    const messages = { activate: "Compte réactivé.", disable: "Compte désactivé.", ban: "Compte banni." };
    notifier(messages[action], action === "ban" ? "warning" : "success");
    await loadUsers();
  };

  const changeStatus = (user: AdminUser, action: "activate" | "disable" | "ban") => {
    const labels = { activate: "réactiver", disable: "désactiver", ban: "bannir" };
    askConfirmation(`${labels[action].charAt(0).toUpperCase()}${labels[action].slice(1)} le compte`, `Cette action sera visible immédiatement par ${user.name}. Voulez-vous continuer ?`, labels[action].charAt(0).toUpperCase() + labels[action].slice(1), async () => applyUserAction(user.id, action));
  };

  if (!accessLoading && (!isAdmin || !hasAdminPermission("users_view"))) return <div className="m-8 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm font-medium text-red-700">Vous n’avez pas le droit de consulter les utilisateurs.</div>;

  const canManageUsers = hasAdminPermission("users_manage");
  const canDeleteUsers = hasAdminPermission("users_delete");

  const deleteUser = async (user: AdminUser) => {
    const response = await fetch("/api/admin/users", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: user.id }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      setError(payload?.error ?? "Le compte n’a pas pu être supprimé.");
      return;
    }
    notifier(`Le compte de ${user.name} a été supprimé.`, "success");
    await loadUsers();
  };

  const requestDelete = (user: AdminUser) => {
    askConfirmation("Supprimer le compte", `Le compte de ${user.name} sera retiré de la plateforme. Cette action est définitive. Voulez-vous continuer ?`, "Supprimer le compte", async () => deleteUser(user));
  };

  return <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-7 p-6 md:p-8">
    <header className="flex flex-col gap-4 border-b border-gray-200/60 pb-6 md:flex-row md:items-center md:justify-between"><div><div className="flex items-center gap-3 text-[#264387]"><Users className="h-7 w-7 text-[#1c6943]" /><h1 className="text-2xl font-bold tracking-tight">Gestion des utilisateurs</h1></div><p className="mt-1 text-sm font-medium text-gray-600">Comptes, permissions et affectations des entreprises.</p></div><button type="button" onClick={() => void loadUsers()} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-[#264387] shadow-sm transition hover:-translate-y-0.5 hover:bg-gray-50 hover:shadow-md"><RefreshCw className="h-4 w-4" />Actualiser</button></header>
    {error && <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-700">{error}</div>}
    <section className="overflow-hidden rounded-[28px] border border-gray-100 bg-white shadow-sm"><div className="flex flex-col gap-2 border-b border-gray-100 px-6 py-5 md:flex-row md:items-center md:justify-between"><div><h2 className="font-semibold text-gray-900">Comptes utilisateurs</h2><p className="mt-1 text-xs text-gray-500">La présence indique si le compte s’est connecté au moins une fois aujourd’hui.</p></div><ShieldCheck className="h-5 w-5 text-[#1c6943]" /></div><div className="overflow-x-auto"><table className="w-full min-w-[900px] border-collapse text-left text-sm"><thead><tr className="bg-gray-50 text-[11px] font-bold uppercase tracking-wider text-gray-500"><th className="px-6 py-4">Utilisateur</th><th className="px-4 py-4">Rôle</th><th className="px-4 py-4">Statut</th><th className="px-4 py-4">Présence du jour</th><th className="px-4 py-4">Dernière activité</th><th className="px-4 py-4">Créé le</th><th className="px-6 py-4 text-right">Actions</th></tr></thead><tbody className="divide-y divide-gray-100">
      {isLoading && <tr><td colSpan={7} className="px-6 py-12 text-center text-gray-500"><span className="inline-flex items-center gap-2">Chargement des comptes…<InlineLoadingAnimation kind="accounts" /></span></td></tr>}
      {!isLoading && users.length === 0 && <tr><td colSpan={7} className="px-6 py-12 text-center text-gray-500">Aucun compte utilisateur trouvé.</td></tr>}
      {users.map((user) => <tr key={user.id} className="fipa-list-row"><td className="px-6 py-4"><p className="font-semibold text-gray-900">{user.name}</p><p className="text-xs text-gray-500">{user.email}</p></td><td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${user.role === "admin" ? "bg-blue-50 text-[#264387]" : "bg-gray-100 text-gray-700"}`}>{user.role === "admin" ? "Administrateur" : "Utilisateur"}</span></td><td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${user.status === "active" ? "bg-emerald-50 text-[#1c6943]" : user.status === "banned" ? "bg-red-50 text-red-700" : "bg-orange-50 text-orange-700"}`}>{statusLabel(user.status)}</span></td><td className="px-4 py-4">{user.presentToday ? <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-[#1c6943]"><UserCheck className="h-3.5 w-3.5" />Présent</span> : <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-2.5 py-1 text-xs font-bold text-gray-600"><UserX className="h-3.5 w-3.5" />Absent</span>}</td><td className="px-4 py-4 text-gray-600">{user.lastSeenAt ? <span className="flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5" />{new Date(user.lastSeenAt).toLocaleString("fr-FR")}</span> : "Jamais"}</td><td className="px-4 py-4 text-gray-600">{new Date(user.createdAt).toLocaleDateString("fr-FR")}</td><td className="px-6 py-4"><div className="flex justify-end gap-2">{canManageUsers && user.status !== "active" && <button type="button" onClick={() => changeStatus(user, "activate")} className="rounded-xl p-2 text-[#1c6943] hover:bg-emerald-50" title="Activer"><Power className="h-4 w-4" /></button>}{canManageUsers && user.status === "active" && user.role !== "admin" && <button type="button" onClick={() => changeStatus(user, "disable")} className="rounded-xl p-2 text-orange-600 hover:bg-orange-50" title="Désactiver"><UserX className="h-4 w-4" /></button>}{canManageUsers && user.status !== "banned" && user.role !== "admin" && <button type="button" onClick={() => changeStatus(user, "ban")} className="rounded-xl p-2 text-red-600 hover:bg-red-50" title="Bannir"><Ban className="h-4 w-4" /></button>}{canDeleteUsers && user.role !== "admin" && <button type="button" onClick={() => requestDelete(user)} className="rounded-xl p-2 text-red-700 hover:bg-red-50" title="Supprimer définitivement"><Trash2 className="h-4 w-4" /></button>}</div></td></tr>)}
    </tbody></table></div></section>
    <ConfirmDialog open={Boolean(confirmation)} title={confirmation?.title ?? "Confirmation"} message={confirmation?.message ?? "Confirmez-vous cette action ?"} confirmLabel={confirmation?.confirmLabel} onCancel={() => setConfirmation(null)} onConfirm={() => { const action = confirmation?.action; setConfirmation(null); if (action) void action(); }} />
  </div>;
}
