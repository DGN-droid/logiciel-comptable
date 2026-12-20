"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, RefreshCw, UserCog } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import InlineLoadingAnimation from "@/components/InlineLoadingAnimation";
import ModalNouvelleEntreprise from "@/components/ModalNouvelleEntreprise";
import { useDonnees } from "@/contexts/DonneesContext";
import { useUserAccess } from "@/lib/auth/use-user-access";

interface AdminUser {
  id: string;
  email: string;
  name: string;
  status: string;
}

const niveauxAcces = [
  { value: "apercu", label: "Aperçu" },
  { value: "consultation", label: "Consultation" },
  { value: "gestion", label: "Gestion" },
] as const;

function niveauAccesLabel(value?: string) {
  return niveauxAcces.find((niveau) => niveau.value === value)?.label ?? "Gestion";
}

export default function AdministrationEntreprisesPage() {
  const router = useRouter();
  const { isAdmin, isPrimaryAdmin, hasAdminPermission, isLoading: accessLoading } = useUserAccess();
  const { entreprises, notifier, rafraichirEntreprises, ajouterEntreprise } = useDonnees();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [isEntrepriseModalOpen, setIsEntrepriseModalOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    title: string;
    message: string;
    action: () => Promise<void>;
  } | null>(null);
  const peutModifierAffectations = hasAdminPermission("companies_assign");
  const peutCreerEntreprise = isPrimaryAdmin;

  const loadUsers = async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/users", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Accès administrateur refusé.");
      setUsers((payload.users ?? []).filter((user: AdminUser) => user.status === "active"));
    } catch (loadError) {
      const isNetworkError = loadError instanceof TypeError && /fetch|network/i.test(loadError.message);
      setError(isNetworkError ? "Cet espace nécessite le rétablissement de la connexion internet." : loadError instanceof Error ? loadError.message : "Impossible de charger les utilisateurs.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (isAdmin) void loadUsers();
      else if (!accessLoading) setIsLoading(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isAdmin, accessLoading]);

  const changeCompanyAssignment = (entrepriseId: string, utilisateurAssigneId: string | null, niveauAcces: string, nomEntreprise: string) => {
    const utilisateur = users.find((user) => user.id === utilisateurAssigneId);
    setConfirmation({
      title: utilisateurAssigneId ? "Affecter l’entreprise" : "Retirer l’affectation",
      message: utilisateurAssigneId
        ? `« ${nomEntreprise} » sera affectée à ${utilisateur?.name ?? "cet utilisateur"}. Continuer ?`
        : `Le créateur conservera la gestion de « ${nomEntreprise} ». Continuer ?`,
      action: async () => {
        const response = await fetch("/api/entreprises", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entrepriseId, utilisateurAssigneId, niveauAcces }),
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => null) as { error?: string } | null;
          setError(payload?.error ?? "L’affectation n’a pas pu être modifiée.");
          return;
        }
        await rafraichirEntreprises();
        notifier(utilisateurAssigneId
          ? `Entreprise affectée en mode « ${niveauAccesLabel(niveauAcces)} ».`
          : "Affectation retirée. Le créateur conserve la gestion.", "success");
      },
    });
  };

  if (!accessLoading && (!isAdmin || !hasAdminPermission("companies_view"))) {
    return <div className="m-8 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm font-medium text-red-700">Vous n’avez pas le droit de consulter les entreprises administratives.</div>;
  }

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-7 p-6 md:p-8">
      <header className="flex flex-col gap-4 border-b border-gray-200/60 pb-6 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-3 text-[#264387]"><Building2 className="h-7 w-7 text-[#1c6943]" /><h1 className="text-2xl font-bold tracking-tight">Gestion des entreprises</h1></div>
          <p className="mt-1 text-sm font-medium text-gray-600">Créez une entreprise avec ses agents, puis affectez-la à l’utilisateur de votre choix.</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {peutCreerEntreprise && <button type="button" onClick={() => setIsEntrepriseModalOpen(true)} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1c6943] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#155435] hover:shadow-md"><Building2 className="h-4 w-4" />Nouvelle entreprise</button>}
          <button type="button" onClick={() => { void loadUsers(); void rafraichirEntreprises(); }} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-[#264387] shadow-sm transition hover:-translate-y-0.5 hover:bg-gray-50 hover:shadow-md"><RefreshCw className="h-4 w-4" />Actualiser</button>
        </div>
      </header>

      {error && <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-700">{error}</div>}

      <section className="rounded-[28px] border border-emerald-100 bg-emerald-50/60 p-6 shadow-sm">
        <div className="flex items-start gap-4">
          <div className="rounded-2xl bg-white p-3 text-[#1c6943] shadow-sm"><UserCog className="h-6 w-6" /></div>
          <div>
            <h2 className="font-semibold text-gray-900">Droits de l’administrateur</h2>
            <p className="mt-1 text-sm leading-6 text-gray-700">Vous pouvez créer une entreprise, ajouter ses agents, affecter l’entreprise à un utilisateur actif et modifier son niveau d’accès. Le créateur conserve ses droits de gestion sur l’entreprise qu’il a créée.</p>
          </div>
        </div>
      </section>

      {!peutModifierAffectations && isAdmin && <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm font-medium text-amber-900">Votre délégation administrative permet la consultation, mais pas la modification des affectations.</div>}

      <section className="overflow-hidden rounded-[28px] border border-gray-100 bg-white shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-gray-100 px-6 py-5"><div><h2 className="font-semibold text-gray-900">Entreprises et affectations</h2><p className="mt-1 text-xs text-gray-500">Affectez une entreprise créée par l’administrateur ou par un autre utilisateur.</p></div><Building2 className="h-5 w-5 text-[#1c6943]" /></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] border-collapse text-left text-sm">
            <thead><tr className="bg-gray-50 text-[11px] font-bold uppercase tracking-wider text-gray-500"><th className="px-6 py-4">Entreprise</th><th className="px-4 py-4">Créée par</th><th className="px-4 py-4">Utilisateur affecté</th><th className="px-4 py-4">Niveau d’accès</th><th className="px-6 py-4">Modifier</th></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading && <tr><td colSpan={5} className="px-6 py-12 text-center text-gray-500"><span className="inline-flex items-center gap-2">Chargement des utilisateurs…<InlineLoadingAnimation kind="data" /></span></td></tr>}
              {!isLoading && entreprises.map((entreprise) => (
                <tr key={entreprise.id} className="fipa-list-row">
                  <td className="px-6 py-4 font-semibold text-gray-900">{entreprise.nom}</td>
                  <td className="px-4 py-4"><p className="font-semibold text-gray-800">{entreprise.createurNom ?? "Administrateur"}</p><p className="text-xs text-gray-500">{entreprise.createurEmail ?? "Adresse non renseignée"}</p></td>
                  <td className="px-4 py-4"><p className="font-semibold text-gray-800">{entreprise.utilisateurAssigneNom ?? "Aucune affectation"}</p><p className="text-xs text-gray-500">{entreprise.utilisateurAssigneEmail ?? "Le créateur conserve la gestion"}</p></td>
                  <td className="px-4 py-4"><select value={entreprise.niveauAcces ?? "gestion"} disabled={!peutModifierAffectations || !entreprise.utilisateurAssigneId} onChange={(event) => changeCompanyAssignment(entreprise.id, entreprise.utilisateurAssigneId ?? null, event.target.value, entreprise.nom)} className="w-full rounded-2xl border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm focus:border-[#264387] focus:outline-none focus:ring-2 focus:ring-[#264387]/20 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400" aria-label={`Niveau d’accès pour ${entreprise.nom}`}>{niveauxAcces.map((niveau) => <option key={niveau.value} value={niveau.value}>{niveau.label}</option>)}</select></td>
                  <td className="px-6 py-4"><select value={entreprise.utilisateurAssigneId ?? ""} disabled={!peutModifierAffectations} onChange={(event) => changeCompanyAssignment(entreprise.id, event.target.value || null, entreprise.niveauAcces ?? "gestion", entreprise.nom)} className="w-full rounded-2xl border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm focus:border-[#264387] focus:outline-none focus:ring-2 focus:ring-[#264387]/20 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400"><option value="">Aucune affectation</option>{users.map((user) => <option key={user.id} value={user.id}>{user.name} · {user.email}</option>)}</select></td>
                </tr>
              ))}
              {!isLoading && entreprises.length === 0 && <tr><td colSpan={5} className="px-6 py-10 text-center text-gray-500">Aucune entreprise enregistrée.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <ModalNouvelleEntreprise
        isOpen={isEntrepriseModalOpen}
        onClose={() => setIsEntrepriseModalOpen(false)}
        onSave={async (entreprise, agents) => {
          const created = await ajouterEntreprise(entreprise, agents);
          if (!created) return;
          await rafraichirEntreprises();
          notifier("Entreprise créée. Vous pouvez maintenant l’affecter à un utilisateur.", "success");
          setIsEntrepriseModalOpen(false);
          router.push("/plannings");
        }}
      />

      <ConfirmDialog open={Boolean(confirmation)} title={confirmation?.title ?? "Confirmation"} message={confirmation?.message ?? "Confirmez-vous cette action ?"} confirmLabel="Confirmer" onCancel={() => setConfirmation(null)} onConfirm={() => { const action = confirmation?.action; setConfirmation(null); if (action) void action(); }} />
    </div>
  );
}
