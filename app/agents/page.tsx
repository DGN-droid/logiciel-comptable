"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useDonnees } from "@/contexts/DonneesContext";
import { StatutAgent } from "@/lib/agents-data";
import { PrimeAgent } from "@/lib/donnees-mock";
import { JourSemaine } from "@/lib/calcul-hs/types";
import ModalAjoutAgent from "@/components/ModalAjoutAgent";
import { Building2, UserPlus, Search, Pencil, Trash2 } from "lucide-react";
import ModalNouvelleEntreprise from "@/components/ModalNouvelleEntreprise";

export default function AgentsPage() {
  const router = useRouter();
  const {
    agentsEntreprise,
    ajouterAgent,
    entreprises,
    entrepriseSelectionneeId,
    entrepriseSelectionnee,
    setEntrepriseSelectionneeId,
    ajouterEntreprise,
  } = useDonnees();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEntrepriseModalOpen, setIsEntrepriseModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedRegime, setSelectedRegime] = useState("Tous");

  const handleSaveAgent = (nouveau: {
    nomComplet: string;
    matricule: string;
    poste: string;
    libelleRegime: string;
    dureeReferenceSemaine: number;
    salaireBaseMensuel: number | null;
    primes: PrimeAgent[];
    inclureHeuresSupDansPaie: boolean | null;
    statut: StatutAgent;
    joursTravail: JourSemaine[];
  }) => {
    ajouterAgent(nouveau);
  };

  const regimesDisponibles = ["Tous", ...Array.from(new Set(agentsEntreprise.map((a) => a.libelleRegime)))];
  const postesDisponibles = Array.from(new Set([
    ...(entrepriseSelectionnee?.postes ?? []),
    ...agentsEntreprise.map((agent) => agent.poste.trim()),
  ].filter(Boolean))).sort();
  const regimesPourAjout = Array.from(new Set(agentsEntreprise.map((agent) => agent.libelleRegime.trim()).filter(Boolean))).sort();
  const peutGererEntreprise = entrepriseSelectionnee?.peutGerer !== false;
  const peutVoirDetailsEntreprise = entrepriseSelectionnee?.peutVoirDetails !== false;

  const agentsFiltres = agentsEntreprise.filter((agent) => {
    const matchSearch =
      agent.nomComplet.toLowerCase().includes(searchTerm.toLowerCase()) ||
      agent.matricule.toLowerCase().includes(searchTerm.toLowerCase()) ||
      agent.poste.toLowerCase().includes(searchTerm.toLowerCase());
    const matchRegime =
      selectedRegime === "Tous" || agent.libelleRegime === selectedRegime;
    return matchSearch && matchRegime;
  });

  return (
    <div className="p-8 max-w-[1600px] mx-auto w-full flex flex-col space-y-8">
      {/* 1. En-tête de page */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-gray-200/60 pb-6">
        <div>
          <h1 className="text-2xl font-bold text-[#264387] tracking-tight">
            Gestion des agents
          </h1>
          <p className="mt-1 text-sm text-gray-600 font-medium">
            Entreprise : {entrepriseSelectionnee?.nom ?? "Aucune entreprise"}
          </p>
          {entrepriseSelectionnee?.createurNom && (
            <p className="mt-1 text-xs text-gray-500">
              Créée par : {entrepriseSelectionnee.createurNom}
              {entrepriseSelectionnee.createurEmail ? ` · ${entrepriseSelectionnee.createurEmail}` : ""}
              {entrepriseSelectionnee.utilisateurAssigneNom ? ` · Responsable : ${entrepriseSelectionnee.utilisateurAssigneNom}` : ""}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => setIsEntrepriseModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-[14px] border border-[#1c6943]/30 bg-white px-4 py-2 text-sm font-semibold text-[#1c6943] shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#1c6943] hover:bg-emerald-50 hover:shadow-md"
          >
            <Building2 className="h-4 w-4" />
            Nouvelle entreprise
          </button>
          {peutGererEntreprise && (
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[#1c6943] hover:bg-[#155435] shadow-sm transition-colors"
            >
              <UserPlus className="w-4 h-4 text-white" />
              Ajouter un agent
            </button>
          )}
        </div>
      </div>

      {/* 3. Barre de recherche et filtres */}
      <div className="fipa-card-enter flex flex-col items-center justify-between gap-4 rounded-[24px] border border-gray-100 bg-white p-4 shadow-sm md:flex-row">
        <div className="fipa-filter-control text-sm w-full md:w-auto">
          <Building2 className="h-4 w-4 text-[#1c6943]" />
          <span className="text-xs text-gray-500 font-medium">Entreprise :</span>
          <select
            value={entrepriseSelectionneeId}
            onChange={(event) => setEntrepriseSelectionneeId(event.target.value)}
            className="bg-transparent font-semibold text-gray-900 focus:outline-none cursor-pointer"
          >
            {entreprises.map((entreprise) => (
              <option key={entreprise.id} value={entreprise.id}>
                {entreprise.nom}{entreprise.peutVoirDetails === false && entreprise.createurNom ? ` — créée par ${entreprise.createurNom}` : ""}
              </option>
            ))}
          </select>
        </div>
        <div className="relative w-full md:w-96">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Rechercher un agent..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#264387]/30 focus:border-[#264387]"
          />
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="fipa-filter-control text-sm w-full md:w-auto">
            <span className="text-xs text-gray-500 font-medium">Régime :</span>
            <select
              value={selectedRegime}
              onChange={(e) => setSelectedRegime(e.target.value)}
              className="bg-transparent font-semibold text-gray-900 focus:outline-none cursor-pointer"
            >
              {regimesDisponibles.map((regime) => (
                <option key={regime} value={regime}>
                  {regime === "Tous" ? "Tous les régimes" : regime}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {!peutVoirDetailsEntreprise && (
        <div className="fipa-card-enter rounded-[24px] border border-blue-100 bg-blue-50/70 px-5 py-4 text-sm text-[#264387] shadow-sm">
          Cette entreprise est visible en aperçu uniquement. Les agents et les détails ne sont pas accessibles avec votre niveau actuel.
        </div>
      )}

      {!peutVoirDetailsEntreprise && entrepriseSelectionnee && (
        <section className="fipa-card-enter rounded-[26px] border border-gray-100 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div><h2 className="font-semibold text-gray-900">Résumé de l’entreprise</h2><p className="mt-1 text-xs text-gray-500">Informations visibles sans accès aux données détaillées.</p></div>
            <Building2 className="h-5 w-5 text-[#1c6943]" />
          </div>
          <div className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div><p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Entreprise</p><p className="mt-1 font-semibold text-gray-900">{entrepriseSelectionnee.nom}</p></div>
            <div><p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Créée par</p><p className="mt-1 font-semibold text-gray-900">{entrepriseSelectionnee.createurNom ?? "Non renseigné"}</p><p className="text-xs text-gray-500">{entrepriseSelectionnee.createurEmail ?? "E-mail non renseigné"}</p></div>
            <div><p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Responsable</p><p className="mt-1 font-semibold text-gray-900">{entrepriseSelectionnee.utilisateurAssigneNom ?? "Aucune affectation"}</p></div>
            <div><p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Accès</p><p className="mt-1 font-semibold text-[#264387]">Aperçu uniquement</p></div>
          </div>
        </section>
      )}

      {peutVoirDetailsEntreprise && !peutGererEntreprise && (
        <div className="fipa-card-enter rounded-[24px] border border-indigo-100 bg-indigo-50/70 px-5 py-4 text-sm text-[#264387] shadow-sm">
          Consultation seule : vous pouvez consulter les agents, mais aucune modification n’est autorisée sur cette entreprise.
        </div>
      )}

      {/* 2. Tableau des agents */}
      <div className="fipa-card-enter overflow-hidden rounded-[26px] border border-gray-100 bg-white shadow-sm transition-shadow duration-300 hover:shadow-md">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="font-semibold text-gray-900 text-base">Liste des agents</h2>
          <span className="text-xs text-gray-500 font-medium">
            {agentsFiltres.length} agent{agentsFiltres.length > 1 ? "s" : ""} affiché{agentsFiltres.length > 1 ? "s" : ""}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-gray-50/70 border-b border-gray-100 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                <th className="py-3 px-6">Agent</th>
                <th className="py-3 px-4">Matricule</th>
                <th className="py-3 px-4">Poste</th>
                <th className="py-3 px-4">Régime</th>
                <th className="py-3 px-4 text-center">Durée réf.</th>
                <th className="py-3 px-4 text-center">Paie</th>
                <th className="py-3 px-4 text-center">Statut</th>
                <th className="py-3 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {agentsFiltres.map((agent) => {
                const isEquiv = agent.libelleRegime.toLowerCase().includes("équivalence") || agent.libelleRegime.toLowerCase().includes("equiv");
                const isActive = agent.statut === "Actif";

                return (
                  <tr
                    key={agent.id}
                    className="fipa-list-row hover:bg-gray-50/80 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-6 font-medium text-gray-900">
                      {agent.nomComplet}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-gray-600">
                      {agent.matricule}
                    </td>
                    <td className="py-3.5 px-4 text-gray-600">{agent.poste}</td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-block px-2.5 py-1 text-xs font-semibold rounded-md ${
                          isEquiv
                            ? "bg-emerald-50 text-[#1c6943] border border-emerald-200"
                            : "bg-blue-50 text-[#264387] border border-blue-200"
                        }`}
                      >
                        {agent.libelleRegime}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center font-bold text-gray-900">
                      {agent.dureeReferenceSemaine}h
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      {agent.salaireBaseMensuel === null || agent.inclureHeuresSupDansPaie === null ? (
                        <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700 border border-amber-200">
                          Paie non définie
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-gray-700">
                          {agent.salaireBaseMensuel.toLocaleString("fr-FR")} FCFA
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 text-xs font-semibold rounded-full ${
                          isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {agent.statut}
                      </span>
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {peutGererEntreprise && <>
                          <button type="button" className="p-1.5 text-gray-400 hover:text-[#264387] hover:bg-blue-50 rounded-lg transition-colors" title="Modifier (factice)"><Pencil className="w-4 h-4" /></button>
                          <button type="button" className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors" title="Désactiver (factice)"><Trash2 className="w-4 h-4" /></button>
                        </>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Modale d'ajout d'agent */}
      <ModalAjoutAgent
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        postesDisponibles={postesDisponibles}
        regimesDisponibles={regimesPourAjout}
        onSave={(nouveau) => {
          handleSaveAgent(nouveau);
        }}
      />
      <ModalNouvelleEntreprise
        isOpen={isEntrepriseModalOpen}
        onClose={() => setIsEntrepriseModalOpen(false)}
        regimesDisponibles={regimesPourAjout}
        onSave={async (entreprise, agentsNouveaux) => {
          const created = await ajouterEntreprise(entreprise, agentsNouveaux);
          if (created) {
            setIsEntrepriseModalOpen(false);
            router.push("/plannings");
          }
          return created;
        }}
      />
    </div>
  );
}
