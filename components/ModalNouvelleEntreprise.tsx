"use client";

import { useEffect, useState } from "react";
import { Building2, Plus, Trash2, X } from "lucide-react";
import { JourSemaine } from "@/lib/calcul-hs/types";
import { Entreprise, PrimeAgent } from "@/lib/donnees-mock";
import { AgentCreationInput, PlanningCreationInput } from "@/contexts/DonneesContext";

interface ModalNouvelleEntrepriseProps {
  isOpen: boolean;
  onClose: () => void;
  regimesDisponibles?: string[];
  initialValues?: {
    entreprise?: Partial<typeof entrepriseInitiale>;
    postes?: string[];
    agents?: AgentCreationInput[];
    plannings?: PlanningCreationInput[];
  };
  onSave: (entreprise: Omit<Entreprise, "id">, agents: AgentCreationInput[], plannings?: PlanningCreationInput[]) => void | Promise<unknown>;
}

interface AgentEntrepriseDraft {
  nomComplet: string;
  matricule: string;
  poste: string;
  postePersonnalise: string;
  libelleRegime: string;
  libelleRegimePersonnalise: string;
  dureeReferenceSemaine: number;
  salaireBaseMensuel: number | "";
  inclureHeuresSupDansPaie: "non-defini" | "oui" | "non";
  statut: "Actif" | "Inactif";
}

const joursOuvres: JourSemaine[] = ["lun", "mar", "mer", "jeu", "ven"];
const OPTION_SAISIE_POSTE = "__saisir_poste__";
const OPTION_SAISIE_LIBELLE = "__saisir_libelle__";
const regimesParDefaut = ["Standard", "Équivalence Vente"];
const entrepriseInitiale = { nom: "", secteur: "", adresse: "", telephone: "", email: "" };
const labelClass = "mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-700";
const inputClass = "w-full rounded-[14px] border border-gray-300 px-3 py-2.5 text-sm text-gray-900 outline-none transition-all focus:border-[#264387] focus:ring-2 focus:ring-[#264387]/20";

const agentInitial = (poste = "Administratif"): AgentEntrepriseDraft => ({
  nomComplet: "",
  matricule: "",
  poste,
  postePersonnalise: "",
  libelleRegime: "Standard",
  libelleRegimePersonnalise: "",
  dureeReferenceSemaine: 40,
  salaireBaseMensuel: "",
  inclureHeuresSupDansPaie: "non-defini",
  statut: "Actif",
});

const convertirAgentImporteEnBrouillon = (agent: AgentCreationInput): AgentEntrepriseDraft => ({
  nomComplet: agent.nomComplet,
  matricule: agent.matricule,
  poste: agent.poste || "Administratif",
  postePersonnalise: "",
  libelleRegime: agent.libelleRegime || "Standard",
  libelleRegimePersonnalise: "",
  dureeReferenceSemaine: agent.dureeReferenceSemaine || 40,
  salaireBaseMensuel: agent.salaireBaseMensuel ?? "",
  inclureHeuresSupDansPaie: agent.inclureHeuresSupDansPaie === null
    ? "non-defini"
    : agent.inclureHeuresSupDansPaie ? "oui" : "non",
  statut: agent.statut === "Inactif" ? "Inactif" : "Actif",
});

export default function ModalNouvelleEntreprise({ isOpen, onClose, regimesDisponibles: regimesRecus = [], initialValues, onSave }: ModalNouvelleEntrepriseProps) {
  const [etape, setEtape] = useState<1 | 2>(1);
  const [entreprise, setEntreprise] = useState(entrepriseInitiale);
  const [postes, setPostes] = useState(["Administratif", "Vendeur"]);
  const [nouveauPoste, setNouveauPoste] = useState("");
  const [agents, setAgents] = useState<AgentEntrepriseDraft[]>([agentInitial()]);
  const [regimesImportes, setRegimesImportes] = useState<string[]>([]);
  const [erreur, setErreur] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    const agentsImportes = initialValues?.agents ?? [];
    const postesImportes = agentsImportes.map((agent) => agent.poste).filter(Boolean);
    const regimesImportesDepuisFichier = agentsImportes.map((agent) => agent.libelleRegime).filter(Boolean);
    setEtape(1);
    setEntreprise({ ...entrepriseInitiale, ...(initialValues?.entreprise ?? {}) });
    setPostes(Array.from(new Set(["Administratif", "Vendeur", ...(initialValues?.postes ?? []), ...postesImportes])));
    setRegimesImportes(Array.from(new Set(regimesImportesDepuisFichier)));
    setNouveauPoste("");
    setAgents(agentsImportes.length > 0 ? agentsImportes.map(convertirAgentImporteEnBrouillon) : [agentInitial()]);
    setErreur("");
  }, [initialValues, isOpen]);

  if (!isOpen) return null;

  const regimesDisponibles = Array.from(new Set([
    ...(regimesRecus.length > 0 ? regimesRecus : regimesParDefaut),
    ...regimesImportes,
  ]));

  const modifierEntreprise = (champ: keyof typeof entrepriseInitiale, valeur: string) => {
    setEntreprise((precedente) => ({ ...precedente, [champ]: valeur }));
  };

  const ajouterPoste = () => {
    const poste = nouveauPoste.trim();
    if (!poste) return;
    setPostes((precedents) => Array.from(new Set([...precedents, poste])));
    setNouveauPoste("");
  };

  const supprimerPoste = (poste: string) => {
    if (postes.length <= 1) return;
    setPostes((precedents) => precedents.filter((item) => item !== poste));
    setAgents((precedents) => precedents.map((agent) => agent.poste === poste ? { ...agent, poste: "" } : agent));
  };

  const modifierAgent = (index: number, champ: keyof AgentEntrepriseDraft, valeur: string) => {
    setAgents((precedents) => precedents.map((agent, agentIndex) => {
      if (agentIndex !== index) return agent;
      if (champ === "dureeReferenceSemaine") return { ...agent, [champ]: Number(valeur) };
      if (champ === "salaireBaseMensuel") return { ...agent, [champ]: valeur === "" ? "" : Number(valeur) };
      return { ...agent, [champ]: valeur };
    }));
  };

  const obtenirPosteAgent = (agent: AgentEntrepriseDraft) => (
    agent.poste === OPTION_SAISIE_POSTE ? agent.postePersonnalise.trim() : agent.poste.trim()
  );

  const obtenirLibelleRegimeAgent = (agent: AgentEntrepriseDraft) => (
    agent.libelleRegime === OPTION_SAISIE_LIBELLE ? agent.libelleRegimePersonnalise.trim() : agent.libelleRegime.trim()
  );

  const passerAEtapeDeux = (event: React.FormEvent) => {
    event.preventDefault();
    if (!entreprise.nom.trim() || !entreprise.secteur.trim()) {
      setErreur("Le nom et le secteur de l’entreprise sont obligatoires.");
      return;
    }
    if (postes.length === 0) {
      setErreur("Ajoutez au moins un poste ou rôle pour cette entreprise.");
      return;
    }
    setErreur("");
    setEtape(2);
  };

  const enregistrer = async (event: React.FormEvent) => {
    event.preventDefault();
    const agentInvalide = agents.some((agent) =>
      !agent.nomComplet.trim() || !agent.matricule.trim() || !obtenirPosteAgent(agent) || !obtenirLibelleRegimeAgent(agent)
      || agent.dureeReferenceSemaine < 20 || agent.dureeReferenceSemaine > 60
      || (agent.salaireBaseMensuel !== "" && Number(agent.salaireBaseMensuel) < 0),
    );
    if (agentInvalide) {
      setErreur("Complétez chaque agent et vérifiez les durées et salaires saisis.");
      return;
    }

    const primes: PrimeAgent[] = [];
    const agentsFinal: AgentCreationInput[] = agents.map((agent) => ({
      nomComplet: agent.nomComplet.trim(),
      matricule: agent.matricule.trim(),
      poste: obtenirPosteAgent(agent),
      libelleRegime: obtenirLibelleRegimeAgent(agent),
      dureeReferenceSemaine: Number(agent.dureeReferenceSemaine),
      salaireBaseMensuel: agent.salaireBaseMensuel === "" ? null : Number(agent.salaireBaseMensuel),
      primes,
      inclureHeuresSupDansPaie: agent.inclureHeuresSupDansPaie === "non-defini" ? null : agent.inclureHeuresSupDansPaie === "oui",
      statut: agent.statut,
      joursTravail: [...joursOuvres],
    }));

    try {
      await onSave(
        { nom: entreprise.nom.trim(), secteur: entreprise.secteur.trim(), adresse: entreprise.adresse.trim(), telephone: entreprise.telephone.trim(), email: entreprise.email.trim(), postes },
        agentsFinal,
        initialValues?.plannings ?? [],
      );
      onClose();
    } catch (saveError) {
      setErreur(saveError instanceof Error ? saveError.message : "L’entreprise n’a pas pu être enregistrée.");
    }
  };

  const revenirAEtapeEntreprise = () => {
    setErreur("");
    setEtape(1);
  };

  const progressionEntreprise = Math.round(([
    entreprise.nom.trim(),
    entreprise.secteur.trim(),
    postes.length > 0 ? postes.join("") : "",
  ].filter(Boolean).length / 3) * 100);

  const progressionAgents = agents.length === 0 ? 0 : Math.round(
    (agents.reduce((total, agent) => total + [
      agent.nomComplet.trim(),
      agent.matricule.trim(),
      obtenirPosteAgent(agent),
      obtenirLibelleRegimeAgent(agent),
      agent.dureeReferenceSemaine >= 20 && agent.dureeReferenceSemaine <= 60 ? "ok" : "",
    ].filter(Boolean).length, 0) / (agents.length * 5)) * 100,
  );

  const remplissageCercle = (progression: number) => Math.max(0.08, Math.min(1, progression / 100));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-[calc(100vw-2rem)] max-w-[1400px] max-h-[92vh] overflow-y-auto rounded-[26px] border border-gray-100 bg-white shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/60 px-7 py-5">
          <div className="flex items-center gap-3">
            <div className="rounded-2xl bg-emerald-50 p-2 text-[#1c6943]"><Building2 className="h-5 w-5" /></div>
            <div><h2 className="text-lg font-bold text-gray-900">Nouvelle entreprise</h2><p className="text-xs text-gray-500">Créez l’entreprise puis rattachez son personnel.</p></div>
          </div>
          <button type="button" onClick={onClose} className="rounded-xl p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700" aria-label="Fermer"><X className="h-5 w-5" /></button>
        </div>

        <div className="border-b border-gray-100 px-7 py-5">
          <div className="mx-auto flex max-w-xl items-start">
            <div className="flex min-w-0 flex-1 flex-col items-center text-center">
              <div className={etape === 1 ? "relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#1c6943] bg-white text-sm font-bold text-[#1c6943] shadow-sm" : "relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#1c6943] bg-[#1c6943] text-sm font-bold text-white shadow-sm"}>
                <span className="absolute inset-1 rounded-full bg-emerald-100 transition-transform duration-500 ease-out" style={{ transform: "scale(" + remplissageCercle(progressionEntreprise) + ")" }} />
                <span className="relative z-10">1</span>
              </div>
              <span className="mt-2 text-xs font-bold uppercase tracking-wider text-[#1c6943]">Entreprise</span>
              <span className="mt-0.5 text-[11px] text-gray-500">{progressionEntreprise}% complété</span>
            </div>

            <div className="relative mt-6 h-1 flex-1 overflow-hidden rounded-full bg-gray-200">
              <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#1c6943] to-[#264387] transition-all duration-700 ease-out" style={{ width: etape === 1 ? "0%" : "100%" }} />
              <div className="absolute -top-1 h-3 w-3 rounded-full bg-[#1c6943] shadow-sm transition-all duration-700 ease-out" style={{ left: etape === 1 ? "0%" : "calc(100% - 0.75rem)" }} />
            </div>

            <div className="flex min-w-0 flex-1 flex-col items-center text-center">
              <div className={etape === 2 ? "relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#264387] bg-white text-sm font-bold text-[#264387] shadow-sm" : "relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-gray-300 bg-gray-100 text-sm font-bold text-gray-400"}>
                <span className="absolute inset-1 rounded-full bg-blue-100 transition-transform duration-500 ease-out" style={{ transform: "scale(" + remplissageCercle(etape === 2 ? progressionAgents : 0) + ")" }} />
                <span className="relative z-10">2</span>
              </div>
              <span className={etape === 2 ? "mt-2 text-xs font-bold uppercase tracking-wider text-[#264387]" : "mt-2 text-xs font-bold uppercase tracking-wider text-gray-400"}>Agents</span>
              <span className="mt-0.5 text-[11px] text-gray-500">{etape === 2 ? progressionAgents : 0}% complété</span>
            </div>
          </div>
        </div>

        {erreur && <p className="mx-7 mt-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{erreur}</p>}

        {etape === 1 ? (
          <form onSubmit={passerAEtapeDeux} className="space-y-6 p-7">
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
              {([
                ["nom", "Nom de l’entreprise", "Ex. Pharmacie Centrale", true],
                ["secteur", "Secteur d’activité", "Ex. Pharmacie", true],
                ["adresse", "Adresse", "Facultatif", false],
                ["telephone", "Téléphone", "Facultatif", false],
              ] as const).map(([champ, label, placeholder, obligatoire]) => (
                <label key={champ} className="block"><span className={labelClass}>{label} {obligatoire && <span className="text-red-500">*</span>}</span><input required={obligatoire} value={entreprise[champ]} onChange={(event) => modifierEntreprise(champ, event.target.value)} placeholder={placeholder} className={inputClass} /></label>
              ))}
              <label className="block md:col-span-2 lg:col-span-4"><span className={labelClass}>E-mail</span><input type="email" value={entreprise.email} onChange={(event) => modifierEntreprise("email", event.target.value)} placeholder="Facultatif" className={inputClass} /></label>
            </div>

            <section className="rounded-2xl border border-blue-200 bg-blue-50/50 p-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div><h3 className="text-sm font-bold text-[#264387]">Postes et rôles de l’entreprise</h3><p className="mt-1 text-xs text-blue-800">Ces rôles seront proposés lors de l’ajout des agents.</p></div>
                <div className="flex gap-2"><input value={nouveauPoste} onChange={(event) => setNouveauPoste(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); ajouterPoste(); } }} placeholder="Saisir un rôle" className="w-48 rounded-[12px] border border-blue-200 bg-white px-3 py-2 text-xs outline-none focus:border-[#264387]" /><button type="button" onClick={ajouterPoste} className="rounded-[12px] bg-[#264387] px-3 py-2 text-xs font-semibold text-white transition-all hover:-translate-y-0.5 hover:bg-[#1d356b]">Ajouter</button></div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">{postes.map((poste) => <span key={poste} className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#264387]">{poste}<button type="button" onClick={() => supprimerPoste(poste)} className="rounded-full p-0.5 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label={"Supprimer " + poste}><Trash2 className="h-3 w-3" /></button></span>)}</div>
            </section>

            <div className="flex justify-end border-t border-gray-100 pt-5"><button type="submit" className="rounded-[14px] bg-[#1c6943] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:-translate-y-0.5 hover:bg-[#155435] hover:shadow-md">Suivant : ajouter les agents</button></div>
          </form>
        ) : (
          <form onSubmit={enregistrer} className="space-y-5 p-7">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center"><div><h3 className="text-base font-bold text-gray-900">Agents de {entreprise.nom}</h3><p className="text-xs text-gray-500">Ajoutez autant de lignes que nécessaire. Le formulaire habituel d’ajout d’agent reste inchangé.</p></div><button type="button" onClick={() => setAgents((precedents) => [...precedents, agentInitial(postes[0])])} className="inline-flex items-center justify-center gap-2 rounded-[14px] border border-[#1c6943]/30 bg-emerald-50 px-4 py-2 text-sm font-semibold text-[#1c6943] transition-all hover:-translate-y-0.5 hover:bg-emerald-100"><Plus className="h-4 w-4" /> Ajouter une ligne</button></div>
            <div className="space-y-4">
              {agents.map((agent, index) => (
                <div key={index} className="rounded-2xl border border-gray-200 bg-gray-50/60 p-5 transition-all hover:border-[#264387]/30 hover:shadow-sm">
                  <div className="mb-4 flex items-center justify-between"><span className="text-xs font-bold uppercase tracking-wider text-[#264387]">Agent {index + 1}</span>{agents.length > 1 && <button type="button" onClick={() => setAgents((precedents) => precedents.filter((_, agentIndex) => agentIndex !== index))} className="rounded-xl p-2 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600" title="Supprimer cette ligne"><Trash2 className="h-4 w-4" /></button>}</div>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                    <label><span className={labelClass}>Nom complet *</span><input required value={agent.nomComplet} onChange={(event) => modifierAgent(index, "nomComplet", event.target.value)} placeholder="Ex. Jean Dupont" className={inputClass} /></label>
                    <label><span className={labelClass}>Matricule *</span><input required value={agent.matricule} onChange={(event) => modifierAgent(index, "matricule", event.target.value)} placeholder="Ex. 4021" className={inputClass} /></label>
                    <label>
                      <span className={labelClass}>Poste / rôle *</span>
                      {agent.poste === OPTION_SAISIE_POSTE ? (
                        <div className="flex gap-2">
                          <input required autoFocus value={agent.postePersonnalise} onChange={(event) => modifierAgent(index, "postePersonnalise", event.target.value)} placeholder="Saisir le poste" className="min-w-0 flex-1 rounded-[14px] border border-[#264387]/40 bg-blue-50/40 px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-[#264387] focus:ring-2 focus:ring-[#264387]/20" />
                          <button type="button" onClick={() => { modifierAgent(index, "poste", postes[0] ?? ""); modifierAgent(index, "postePersonnalise", ""); }} className="rounded-[14px] border border-gray-300 bg-white px-2.5 text-[10px] font-semibold text-gray-600 transition-colors hover:bg-gray-50" title="Revenir à la liste">Liste</button>
                        </div>
                      ) : (
                        <select required value={agent.poste} onChange={(event) => modifierAgent(index, "poste", event.target.value)} className={inputClass + " bg-white"}>
                          {postes.map((poste) => <option key={poste} value={poste}>{poste}</option>)}
                          <option value={OPTION_SAISIE_POSTE}>Saisir un poste</option>
                        </select>
                      )}
                    </label>
                    <label>
                      <span className={labelClass}>Libellé du régime *</span>
                      {agent.libelleRegime === OPTION_SAISIE_LIBELLE ? (
                        <div className="flex gap-2">
                          <input required autoFocus value={agent.libelleRegimePersonnalise} onChange={(event) => modifierAgent(index, "libelleRegimePersonnalise", event.target.value)} placeholder="Saisir le libellé du régime" className="min-w-0 flex-1 rounded-[14px] border border-[#264387]/40 bg-blue-50/40 px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-[#264387] focus:ring-2 focus:ring-[#264387]/20" />
                          <button type="button" onClick={() => { modifierAgent(index, "libelleRegime", regimesDisponibles[0] ?? ""); modifierAgent(index, "libelleRegimePersonnalise", ""); }} className="rounded-[14px] border border-gray-300 bg-white px-2.5 text-[10px] font-semibold text-gray-600 transition-colors hover:bg-gray-50" title="Revenir à la liste">Liste</button>
                        </div>
                      ) : (
                        <select required value={agent.libelleRegime} onChange={(event) => modifierAgent(index, "libelleRegime", event.target.value)} className={inputClass + " bg-white"}>
                          {regimesDisponibles.map((regime) => <option key={regime} value={regime}>{regime}</option>)}
                          <option value={OPTION_SAISIE_LIBELLE}>Saisir un libellé</option>
                        </select>
                      )}
                    </label>
                    <label><span className={labelClass}>Durée hebdomadaire *</span><input required type="number" min="20" max="60" step="0.5" value={agent.dureeReferenceSemaine} onChange={(event) => modifierAgent(index, "dureeReferenceSemaine", event.target.value)} className={inputClass} /></label>
                    <label><span className={labelClass}>Salaire mensuel (FCFA)</span><input type="number" min="0" step="1000" value={agent.salaireBaseMensuel} onChange={(event) => modifierAgent(index, "salaireBaseMensuel", event.target.value)} placeholder="Facultatif" className={inputClass} /></label>
                    <label><span className={labelClass}>Inclure les HS dans la paie</span><select value={agent.inclureHeuresSupDansPaie} onChange={(event) => modifierAgent(index, "inclureHeuresSupDansPaie", event.target.value)} className={inputClass + " bg-white"}><option value="non-defini">Paie non définie</option><option value="oui">Oui</option><option value="non">Non</option></select></label>
                    <label><span className={labelClass}>Statut</span><select value={agent.statut} onChange={(event) => modifierAgent(index, "statut", event.target.value)} className={inputClass + " bg-white"}><option value="Actif">Actif</option><option value="Inactif">Inactif</option></select></label>
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-col-reverse justify-between gap-3 border-t border-gray-100 pt-5 sm:flex-row"><button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); revenirAEtapeEntreprise(); }} className="rounded-[14px] bg-gray-100 px-5 py-2.5 text-sm font-semibold text-gray-700 transition-all hover:-translate-y-0.5 hover:bg-gray-200">Retour à l’entreprise</button><button type="submit" className="rounded-[14px] bg-[#1c6943] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:-translate-y-0.5 hover:bg-[#155435] hover:shadow-md">Créer l’entreprise et enregistrer les agents</button></div>
          </form>
        )}
      </div>
    </div>
  );
}
