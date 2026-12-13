"use client";

import { useEffect, useState } from "react";
import { RefreshCw, Settings, ShieldCheck, UserPlus, UserRoundX } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import InlineLoadingAnimation from "@/components/InlineLoadingAnimation";
import { useDonnees } from "@/contexts/DonneesContext";
import { useUserAccess } from "@/lib/auth/use-user-access";
import { ADMIN_PERMISSION_DEFINITIONS, permissionsForLevel, type AdminPermission, type AdminPermissions } from "@/lib/auth/permissions";

type AdminLevel = "consultation" | "gestion" | "complet";

interface ActiveUser { id: string; name: string; email: string; }
interface Delegation extends ActiveUser { accessLevel: AdminLevel; permissions: AdminPermissions; createdAt: string; }

function niveauTechnique(permissions: AdminPermissions): AdminLevel {
  if (Object.values(permissions).every(Boolean)) return "complet";
  const gestion = permissionsForLevel("gestion");
  if (Object.entries(gestion).every(([key, value]) => permissions[key as AdminPermission] === value)) return "gestion";
  return "consultation";
}

function enabledLabels(permissions: AdminPermissions) {
  return ADMIN_PERMISSION_DEFINITIONS.filter((definition) => permissions[definition.key]).map((definition) => definition.label);
}

export default function AdministrationParametresPage() {
  const { isAdmin, isPrimaryAdmin, isLoading: accessLoading } = useUserAccess();
  const { notifier } = useDonnees();
  const [users, setUsers] = useState<ActiveUser[]>([]);
  const [delegations, setDelegations] = useState<Delegation[]>([]);
  const [selectedUser, setSelectedUser] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<AdminPermissions>(permissionsForLevel("consultation"));
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<{ user: Delegation; action: () => Promise<void> } | null>(null);

  const loadDelegations = async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/delegations", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Les paramètres administrateur sont indisponibles.");
      setUsers(payload.users ?? []);
      setDelegations(payload.delegations ?? []);
      setSelectedUser((current: string) => current || payload.users?.[0]?.id || "");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Les paramètres administrateur n'ont pas pu être chargés.");
    } finally { setIsLoading(false); }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => { if (isPrimaryAdmin) void loadDelegations(); else if (!accessLoading) setIsLoading(false); }, 0);
    return () => window.clearTimeout(timer);
  }, [isPrimaryAdmin, accessLoading]);

  useEffect(() => {
    const existing = delegations.find((delegation) => delegation.id === selectedUser);
    setSelectedPermissions(existing?.permissions ?? permissionsForLevel("consultation"));
  }, [selectedUser, delegations]);

  const togglePermission = (permission: AdminPermission) => setSelectedPermissions((current) => ({ ...current, [permission]: !current[permission] }));

  const delegate = async () => {
    if (!selectedUser) return;
    setIsSaving(true); setError("");
    try {
      const accessLevel = niveauTechnique(selectedPermissions);
      const response = await fetch("/api/admin/delegations", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: selectedUser, accessLevel, permissions: selectedPermissions }) });
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error || "Les droits n'ont pas pu être enregistrés.");
      notifier("Les droits sélectionnés ont été enregistrés.", "success");
      await loadDelegations();
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : "Les droits n'ont pas pu être enregistrés."); }
    finally { setIsSaving(false); }
  };

  const revoke = (delegation: Delegation) => setConfirmation({ user: delegation, action: async () => {
    const response = await fetch("/api/admin/delegations", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: delegation.id }) });
    const payload = await response.json().catch(() => null) as { error?: string } | null;
    if (!response.ok) throw new Error(payload?.error || "Les droits n'ont pas pu être retirés.");
    notifier("Droits administratifs retirés.", "success"); await loadDelegations();
  } });

  if (!accessLoading && !isAdmin) return <div className="m-8 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm font-medium text-red-700">Cette page est réservée à l’administrateur.</div>;

  return <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-7 p-6 md:p-8">
    <header className="flex flex-col gap-4 border-b border-gray-200/60 pb-6 md:flex-row md:items-center md:justify-between"><div><div className="flex items-center gap-3 text-[#264387]"><Settings className="h-6 w-6 text-[#1c6943]" /><h1 className="text-2xl font-bold tracking-tight">Paramètres administrateur</h1></div><p className="mt-1 text-sm font-medium text-gray-600">Attribuez précisément chaque capacité administrative, avec une explication claire pour chaque droit.</p></div>{isPrimaryAdmin && <button type="button" onClick={() => void loadDelegations()} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-[#264387] shadow-sm hover:bg-gray-50"><RefreshCw className="h-4 w-4" />Actualiser</button>}</header>
    {error && <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-700">{error}</div>}
    {!isPrimaryAdmin && isAdmin && <section className="rounded-[28px] border border-amber-200 bg-amber-50 p-6 text-sm leading-6 text-amber-900">Seul l’administrateur principal peut attribuer ou retirer des droits administratifs.</section>}
    {isPrimaryAdmin && <>
      <section className="rounded-[28px] border border-emerald-100 bg-emerald-50/60 p-6 shadow-sm"><div className="flex items-start gap-4"><div className="rounded-2xl bg-white p-3 text-[#1c6943] shadow-sm"><UserPlus className="h-6 w-6" /></div><div className="min-w-0 flex-1"><h2 className="font-semibold text-gray-900">Déléguer des droits</h2><p className="mt-1 text-sm leading-6 text-gray-700">Chaque interrupteur correspond à une capacité distincte. Le compte ne recevra que les accès activés ci-dessous.</p><div className="mt-5 grid gap-3 md:grid-cols-[1fr_auto] md:items-end"><label className="text-sm font-semibold text-gray-700">Utilisateur<select value={selectedUser} onChange={(event) => setSelectedUser(event.target.value)} disabled={isLoading || users.length === 0} className="mt-2 w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm font-medium outline-none focus:border-[#264387]">{users.length === 0 && <option value="">Aucun compte utilisateur actif</option>}{users.map((user) => <option key={user.id} value={user.id}>{user.name} · {user.email}</option>)}</select></label><button type="button" onClick={() => void delegate()} disabled={isSaving || !selectedUser} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1c6943] px-4 py-3 text-sm font-bold text-white hover:bg-[#155435] disabled:cursor-not-allowed disabled:opacity-50">{isSaving ? "Enregistrement…" : "Enregistrer"}</button></div><div className="mt-5 grid gap-3 md:grid-cols-2">{ADMIN_PERMISSION_DEFINITIONS.map((definition) => { const enabled = selectedPermissions[definition.key]; return <div key={definition.key} className={`rounded-2xl border p-4 transition ${enabled ? "border-emerald-200 bg-white" : "border-gray-200 bg-gray-50/70"}`}><div className="flex items-start justify-between gap-3"><div><p className="text-sm font-semibold text-gray-900">{definition.label}</p><p className="mt-1 text-xs leading-5 text-gray-600">{definition.description}</p></div><button type="button" role="switch" aria-checked={enabled} onClick={() => togglePermission(definition.key)} className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition ${enabled ? "bg-[#1c6943]" : "bg-gray-300"}`} aria-label={`${enabled ? "Désactiver" : "Activer"} : ${definition.label}`}><span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition ${enabled ? "left-6" : "left-1"}`} /></button></div></div>; })}</div><p className="mt-4 text-xs text-gray-600">Les règles de majoration sont séparées des droits de consultation. Aucun droit n’altère le moteur de calcul.</p></div></div></section>
      <section className="overflow-hidden rounded-[28px] border border-gray-100 bg-white shadow-sm"><div className="flex items-center justify-between border-b border-gray-100 px-6 py-5"><div><h2 className="font-semibold text-gray-900">Délégations actives</h2><p className="mt-1 text-xs text-gray-500">Les utilisateurs voient uniquement les capacités qui leur sont accordées.</p></div><ShieldCheck className="h-5 w-5 text-[#1c6943]" /></div>{isLoading ? <p className="px-6 py-10 text-center text-sm text-gray-500"><span className="inline-flex items-center gap-2">Chargement…<InlineLoadingAnimation kind="accounts" /></span></p> : delegations.length === 0 ? <p className="px-6 py-10 text-center text-sm text-gray-500">Aucune délégation active.</p> : <div className="divide-y divide-gray-100">{delegations.map((delegation) => <div key={delegation.id} className="flex flex-col gap-4 px-6 py-5 md:flex-row md:items-center md:justify-between"><div><p className="font-semibold text-gray-900">{delegation.name}</p><p className="text-xs text-gray-500">{delegation.email}</p><p className="mt-2 text-xs leading-5 text-gray-600">{enabledLabels(delegation.permissions).join(" · ") || "Aucun accès administratif activé"}</p></div><div className="flex items-center gap-3"><span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-bold text-[#264387]">{niveauTechnique(delegation.permissions) === "consultation" && enabledLabels(delegation.permissions).length > 0 ? "Droits personnalisés" : niveauTechnique(delegation.permissions)}</span><button type="button" onClick={() => revoke(delegation)} className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50"><UserRoundX className="h-4 w-4" />Retirer</button></div></div>)}</div>}</section>
    </>}
    <ConfirmDialog open={Boolean(confirmation)} title="Retirer les droits administratifs" message={confirmation ? `Les droits de ${confirmation.user.name} seront retirés immédiatement. Continuer ?` : "Confirmez-vous cette action ?"} confirmLabel="Retirer les droits" onCancel={() => setConfirmation(null)} onConfirm={() => { const action = confirmation?.action; setConfirmation(null); if (action) void action().catch((actionError) => setError(actionError instanceof Error ? actionError.message : "L'action n'a pas pu être appliquée.")); }} />
  </div>;
}
