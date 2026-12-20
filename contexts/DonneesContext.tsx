"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { agentsMock, entreprisesMock, entrepriseMockId, planningsSemaineMock, joursFeriesMock, AgentComplet, Entreprise, PrimeAgent, semaineMock } from "@/lib/donnees-mock";
import { nomsJoursFeries2026 } from "@/lib/jours-feries";
import { JourSemaine, SemainePlanning, CreneauTravail, TypeRegime } from "@/lib/calcul-hs/types";
import { StatutAgent } from "@/lib/agents-data";
import { NotePeriode } from "@/lib/notes-calendrier";
import { REGLES_MAJORATION_PAR_DEFAUT, ReglesMajoration } from "@/lib/calcul-hs/regles-majoration";
import { cleSuiviJour, SuiviJour, StatutSuiviJour } from "@/lib/suivi-heures";

export type TypeNotification = "success" | "info" | "warning" | "error";

export interface NotificationFipa {
  id: string;
  message: string;
  type: TypeNotification;
  createdAt?: string;
}

export interface AgentCreationInput {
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
  entrepriseId?: string;
}

export interface PlanningCreationInput {
  agentNomComplet: string;
  date: string;
  heureDebut: string;
  heureFin: string;
  entrepriseNom?: string;
}

interface DonneesEntrepriseSnapshot {
  agents: AgentComplet[];
  plannings: Record<string, SemainePlanning>;
  joursFeries: string[];
  joursFeriesGouvernement: string[];
  nomsJoursFeries: Record<string, string>;
  suivisJours: Record<string, SuiviJour>;
  notesPeriodes: NotePeriode[];
}

interface DonneesContextType {
  agents: AgentComplet[];
  agentsEntreprise: AgentComplet[];
  entreprises: Entreprise[];
  entrepriseSelectionneeId: string;
  entrepriseSelectionnee: Entreprise | undefined;
  setEntrepriseSelectionneeId: (id: string) => void;
  rafraichirEntreprises: () => Promise<boolean>;
  ajouterEntreprise: (entreprise: Omit<Entreprise, "id">, agents: AgentCreationInput[], plannings?: PlanningCreationInput[]) => Promise<boolean>;
  plannings: Record<string, SemainePlanning>;
  joursFeries: string[];
  joursFeriesGouvernement: string[];
  nomsJoursFeries: Record<string, string>;
  suivisJours: Record<string, SuiviJour>;
  modifierSuiviJour: (agentId: string, date: string, statut: StatutSuiviJour, note: string, statutNuit?: StatutSuiviJour) => void;
  regles: ReglesMajoration;
  modifierReglesMajoration: (nouvellesRegles: ReglesMajoration) => Promise<boolean>;
  dateReference: string;
  setDateReference: (date: string) => void;
  notesPeriodes: NotePeriode[];
  ajouterNotePeriode: (note: Omit<NotePeriode, "id">) => void;
  supprimerNotePeriode: (id: string) => void;
  notifications: NotificationFipa[];
  notifier: (message: string, type?: TypeNotification) => void;
  fermerNotification: (id: string) => void;
  ajouterAgent: (agent: AgentCreationInput) => void;
  modifierConfigurationPaie: (
    agentId: string,
    salaireBaseMensuel: number | null,
    inclureHeuresSupDansPaie: boolean | null,
    primes: PrimeAgent[],
  ) => void;
  modifierPlanningAgent: (
    agentId: string,
    jour: keyof SemainePlanning,
    creneaux: CreneauTravail[],
    heuresRealisees?: number | null,
    heuresRealiseesManuellement?: boolean,
    heuresRealiseesJour?: number | null,
    heuresRealiseesNuit?: number | null,
    heuresRealiseesJourManuellement?: boolean,
    heuresRealiseesNuitManuellement?: boolean,
  ) => void;
  reinitialiserSemaine: (dateDebut: string, dateFin: string) => void;
  ajouterJourFerie: (nom: string, date: string) => void;
  supprimerJourFerie: (date: string) => void;
}

const DonneesContext = createContext<DonneesContextType | undefined>(undefined);

const HORAIRE_HABITUEL_PAR_DEFAUT: CreneauTravail[] = [
  { heureDebut: "08:00", heureFin: "17:30" },
];

export function DonneesProvider({ children }: { children: React.ReactNode }) {
  const [agents, setAgents] = useState<AgentComplet[]>(agentsMock);
  const [entreprises, setEntreprises] = useState<Entreprise[]>(entreprisesMock);
  const [entrepriseSelectionneeId, setEntrepriseSelectionneeId] = useState(entrepriseMockId);
  const [plannings, setPlannings] = useState<Record<string, SemainePlanning>>(planningsSemaineMock);
  const [joursFeries, setJoursFeries] = useState<string[]>(joursFeriesMock);
  const [joursFeriesGouvernement, setJoursFeriesGouvernement] = useState<string[]>([]);
  const [nomsJoursFeries, setNomsJoursFeries] = useState<Record<string, string>>(nomsJoursFeries2026);
  const [suivisJours, setSuivisJours] = useState<Record<string, SuiviJour>>({});
  const [regles, setRegles] = useState<ReglesMajoration>(REGLES_MAJORATION_PAR_DEFAUT);
  const [dateReference, setDateReference] = useState(semaineMock.dateFin);
  const [notesPeriodes, setNotesPeriodes] = useState<NotePeriode[]>([]);
  const [notifications, setNotifications] = useState<NotificationFipa[]>([]);
  const [notesChargees, setNotesChargees] = useState(false);
  const [suivisCharges, setSuivisCharges] = useState(false);
  const [feriesCharges, setFeriesCharges] = useState(false);
  const [donneesParEntreprise, setDonneesParEntreprise] = useState<Record<string, Partial<DonneesEntrepriseSnapshot>>>({});
  const rafraichissementEntreprisesEnCours = useRef(false);
  const dernierRafraichissementEntreprises = useRef(0);

  const chargerNotifications = async () => {
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok) return;
      const payload = await response.json() as { notifications?: Array<{ id: string; message: string; type: string; createdAt?: string }> };
      const notificationsDistantes: NotificationFipa[] = (payload.notifications ?? [])
        .filter((notification) => typeof notification.id === "string" && typeof notification.message === "string" && ["success", "info", "warning", "error"].includes(notification.type))
        .map((notification) => ({ ...notification, type: notification.type as TypeNotification }));
      if (notificationsDistantes.length === 0) return;
      setNotifications((precedentes) => {
        const idsDistants = new Set(notificationsDistantes.map((notification) => notification.id));
        return [...notificationsDistantes, ...precedentes.filter((notification) => !idsDistants.has(notification.id))].slice(0, 5);
      });
    } catch {
      // Les notifications distantes restent facultatives hors connexion.
    }
  };

  const entrepriseSelectionnee = entreprises.find((entreprise) => entreprise.id === entrepriseSelectionneeId);
  const agentsEntreprise = entrepriseSelectionnee?.peutVoirDetails === false
    ? []
    : agents.filter((agent) => agent.entrepriseId === entrepriseSelectionneeId);
  const entrepriseEstGerable = (entrepriseId: string) => entreprises.find((entreprise) => entreprise.id === entrepriseId)?.peutGerer !== false;

  const synchroniserDonneesEntreprise = async (
    entrepriseId: string,
    modifications: Partial<DonneesEntrepriseSnapshot> = {},
  ) => {
    const agentsSource = modifications.agents ?? agents;
    const planningsSource = modifications.plannings ?? plannings;
    const snapshot: DonneesEntrepriseSnapshot = {
      agents: agentsSource.filter((agent) => agent.entrepriseId === entrepriseId),
      plannings: Object.fromEntries(agentsSource.filter((agent) => agent.entrepriseId === entrepriseId).map((agent) => [agent.id, planningsSource[agent.id]]).filter(([, planning]) => Boolean(planning))),
      joursFeries: modifications.joursFeries ?? joursFeries,
      joursFeriesGouvernement: modifications.joursFeriesGouvernement ?? joursFeriesGouvernement,
      nomsJoursFeries: modifications.nomsJoursFeries ?? nomsJoursFeries,
      suivisJours: modifications.suivisJours ?? suivisJours,
      notesPeriodes: modifications.notesPeriodes ?? notesPeriodes,
    };
    try {
      const response = await fetch("/api/entreprises", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "donnees", entrepriseId, donnees: snapshot }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        notifier(payload?.error ?? "Les données n’ont pas pu être synchronisées avec la base de données.", "warning");
        return false;
      }
      return true;
    } catch {
      notifier("Données conservées localement. La synchronisation sera réessayée au retour de la connexion.", "warning");
      return false;
    }
  };

  const rafraichirEntreprises = async () => {
    if (rafraichissementEntreprisesEnCours.current) return false;
    if (Date.now() - dernierRafraichissementEntreprises.current < 1500) return false;
    rafraichissementEntreprisesEnCours.current = true;
    dernierRafraichissementEntreprises.current = Date.now();
    window.dispatchEvent(new Event("fipa:data-refresh"));
    try {
      const response = await fetch("/api/entreprises");
      if (!response.ok) return false;
      const payload = await response.json() as { entreprises?: Array<Entreprise & { agents?: AgentComplet[]; plannings?: Record<string, SemainePlanning>; donnees?: Partial<DonneesEntrepriseSnapshot> | null }> };
      if (!Array.isArray(payload.entreprises)) return false;

      setEntreprises((precedentes) => payload.entreprises!.map((distante) => {
        const locale = precedentes.find((entreprise) => entreprise.id === distante.id);
        return {
          ...locale,
          ...distante,
          postes: distante.peutVoirDetails === false ? [] : (distante.postes.length > 0 ? distante.postes : locale?.postes ?? []),
        };
      }));
      const agentsDistants = payload.entreprises.flatMap((entreprise) => (entreprise.agents ?? []).map((agent) => ({
        ...agent,
        // L'entreprise renvoyée par le serveur est la source de vérité.
        // Cela rattache aussi correctement les anciennes données dont
        // l'identifiant d'entreprise était absent ou obsolète.
        entrepriseId: entreprise.id,
      })));
      const planningsDistants = Object.assign({}, ...payload.entreprises.map((entreprise) => entreprise.plannings ?? {}));
      if (agentsDistants.length > 0) {
        setAgents((precedents) => {
          const distantsParId = new Map(agentsDistants.map((agent) => [agent.id, agent]));
          return [...agentsDistants, ...precedents.filter((agent) => !distantsParId.has(agent.id))];
        });
      }
      if (Object.keys(planningsDistants).length > 0) {
        setPlannings((precedents) => ({ ...precedents, ...planningsDistants }));
      }
      const snapshots = Object.fromEntries(payload.entreprises.flatMap((entreprise) => {
        if (entreprise.donnees && typeof entreprise.donnees === "object") return [[entreprise.id, entreprise.donnees]];
        if ((entreprise.agents?.length ?? 0) > 0 || Object.keys(entreprise.plannings ?? {}).length > 0) {
          return [[entreprise.id, { agents: entreprise.agents ?? [], plannings: entreprise.plannings ?? {} }]];
        }
        return [];
      }));
      if (Object.keys(snapshots).length > 0) setDonneesParEntreprise((precedentes) => ({ ...precedentes, ...snapshots }));
      setEntrepriseSelectionneeId((precedente) => payload.entreprises?.some((entreprise) => entreprise.id === precedente) ? precedente : payload.entreprises?.[0]?.id ?? precedente);
      return true;
    } catch {
      return false;
    } finally {
      rafraichissementEntreprisesEnCours.current = false;
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => { void rafraichirEntreprises(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const donnees = donneesParEntreprise[entrepriseSelectionneeId];
    if (!donnees) return;
    if (donnees.agents) setAgents((precedents) => {
      const ids = new Set(donnees.agents!.map((agent) => agent.id));
      return [...donnees.agents!, ...precedents.filter((agent) => !ids.has(agent.id) && agent.entrepriseId !== entrepriseSelectionneeId)];
    });
    if (donnees.plannings) setPlannings((precedents) => ({ ...precedents, ...donnees.plannings }));
    if (donnees.joursFeries) setJoursFeries(donnees.joursFeries);
    if (donnees.joursFeriesGouvernement) setJoursFeriesGouvernement(donnees.joursFeriesGouvernement);
    if (donnees.nomsJoursFeries) setNomsJoursFeries(donnees.nomsJoursFeries);
    if (donnees.suivisJours) setSuivisJours(donnees.suivisJours);
    if (donnees.notesPeriodes) setNotesPeriodes(donnees.notesPeriodes);
  }, [donneesParEntreprise, entrepriseSelectionneeId]);

  useEffect(() => {
    void chargerNotifications();
    const rafraichir = () => { void chargerNotifications(); void rafraichirEntreprises(); };
    window.addEventListener("fipa:navigation", rafraichir);
    window.addEventListener("focus", rafraichir);
    return () => {
      window.removeEventListener("fipa:navigation", rafraichir);
      window.removeEventListener("focus", rafraichir);
    };
  }, []);

  useEffect(() => {
    try {
      const notesSauvegardees = window.localStorage.getItem("fipa_notes_periodes");
      if (notesSauvegardees) setNotesPeriodes(JSON.parse(notesSauvegardees) as NotePeriode[]);
      const suivisSauvegardes = window.localStorage.getItem("fipa_suivis_jours");
      if (suivisSauvegardes) setSuivisJours(JSON.parse(suivisSauvegardes) as Record<string, SuiviJour>);
      const feriesSauvegardes = window.localStorage.getItem("fipa_jours_feries");
      if (feriesSauvegardes) setJoursFeries(JSON.parse(feriesSauvegardes) as string[]);
      const feriesGouvernementSauvegardes = window.localStorage.getItem("fipa_jours_feries_gouvernement");
      if (feriesGouvernementSauvegardes) {
        setJoursFeriesGouvernement(JSON.parse(feriesGouvernementSauvegardes) as string[]);
      }
      const nomsFeriesSauvegardes = window.localStorage.getItem("fipa_noms_jours_feries");
      if (nomsFeriesSauvegardes) setNomsJoursFeries(JSON.parse(nomsFeriesSauvegardes) as Record<string, string>);
    } catch {
      // Les notes restent disponibles en mémoire si le stockage local est indisponible.
    } finally {
      setNotesChargees(true);
      setSuivisCharges(true);
      setFeriesCharges(true);
    }
  }, []);

  useEffect(() => {
    if (notesChargees) window.localStorage.setItem("fipa_notes_periodes", JSON.stringify(notesPeriodes));
  }, [notesPeriodes, notesChargees]);

  useEffect(() => {
    fetch("/api/regles-majoration")
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (payload?.regles) setRegles(payload.regles as ReglesMajoration);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (suivisCharges) window.localStorage.setItem("fipa_suivis_jours", JSON.stringify(suivisJours));
  }, [suivisJours, suivisCharges]);

  useEffect(() => {
    if (feriesCharges) {
      window.localStorage.setItem("fipa_jours_feries", JSON.stringify(joursFeries));
      window.localStorage.setItem("fipa_jours_feries_gouvernement", JSON.stringify(joursFeriesGouvernement));
      window.localStorage.setItem("fipa_noms_jours_feries", JSON.stringify(nomsJoursFeries));
    }
  }, [joursFeries, joursFeriesGouvernement, nomsJoursFeries, feriesCharges]);

  const ajouterAgent = (nouveau: AgentCreationInput) => {
    const id = Date.now().toString();
    const entrepriseId = nouveau.entrepriseId ?? entrepriseSelectionneeId;
    const entrepriseCible = entreprises.find((entreprise) => entreprise.id === entrepriseId);
    if (entrepriseCible?.peutGerer === false) {
      notifier("Vous ne pouvez pas modifier cette entreprise.", "error");
      return;
    }
    const nouvelAgent: AgentComplet = {
      id,
      entrepriseId,
      nomComplet: nouveau.nomComplet,
      matricule: nouveau.matricule,
      poste: nouveau.poste,
      libelleRegime: nouveau.libelleRegime,
      regime: (nouveau.dureeReferenceSemaine === 40 ? "Standard" : "Equivalence") as TypeRegime,
      dureeReferenceSemaine: nouveau.dureeReferenceSemaine,
      salaireBaseMensuel: nouveau.salaireBaseMensuel,
      primes: nouveau.primes.map((prime) => ({ ...prime })),
      inclureHeuresSupDansPaie: nouveau.inclureHeuresSupDansPaie,
      statut: nouveau.statut,
      joursTravail: [...nouveau.joursTravail],
    };

    const agentsSuivants = [nouvelAgent, ...agents];
    setAgents(agentsSuivants);
    notifier("Nouvel agent créé.");

    // Initialiser un planning vide pour la semaine S30 pour ce nouvel agent
    const planningVide: SemainePlanning = {
      lun: { date: "2026-07-27", creneaux: [] },
      mar: { date: "2026-07-28", creneaux: [] },
      mer: { date: "2026-07-29", creneaux: [] },
      jeu: { date: "2026-07-30", creneaux: [] },
      ven: { date: "2026-07-31", creneaux: [] },
      sam: { date: "2026-08-01", creneaux: [] },
      dim: { date: "2026-08-02", creneaux: [] },
    };
    const planningsSuivants = { ...plannings, [id]: planningVide };
    setPlannings(planningsSuivants);
    void synchroniserDonneesEntreprise(entrepriseId, { agents: agentsSuivants, plannings: planningsSuivants });
  };

  const ajouterEntreprise = async (nouvelle: Omit<Entreprise, "id">, agentsNouveaux: AgentCreationInput[], planningsImportes: PlanningCreationInput[] = []) => {
    const entrepriseId = "entreprise-" + Date.now();
    const entreprise: Entreprise = {
      ...nouvelle,
      id: entrepriseId,
      postes: Array.from(new Set(nouvelle.postes.map((poste) => poste.trim()).filter(Boolean))),
    };
    const nouveauxAgents: AgentComplet[] = agentsNouveaux.map((nouveau, index) => ({
      id: entrepriseId + "-agent-" + (index + 1),
      entrepriseId,
      nomComplet: nouveau.nomComplet,
      matricule: nouveau.matricule,
      poste: nouveau.poste,
      libelleRegime: nouveau.libelleRegime,
      regime: (nouveau.dureeReferenceSemaine === 40 ? "Standard" : "Equivalence") as TypeRegime,
      dureeReferenceSemaine: nouveau.dureeReferenceSemaine,
      salaireBaseMensuel: nouveau.salaireBaseMensuel,
      primes: nouveau.primes.map((prime) => ({ ...prime })),
      inclureHeuresSupDansPaie: nouveau.inclureHeuresSupDansPaie,
      statut: nouveau.statut,
      joursTravail: [...nouveau.joursTravail],
    }));
    const dateLocale = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const lundiDeLaSemaine = (dateIso: string) => {
      const [annee, mois, jour] = dateIso.split("-").map(Number);
      const date = new Date(annee, (mois || 1) - 1, jour || 1);
      date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
      return date;
    };
    const dateReference = planningsImportes[0]?.date || "2026-07-27";
    const planningVide = (dateDeReference = dateReference): SemainePlanning => {
      const lundi = lundiDeLaSemaine(dateDeReference);
      const dates = Array.from({ length: 7 }, (_, index) => {
        const date = new Date(lundi);
        date.setDate(lundi.getDate() + index);
        return dateLocale(date);
      });
      return {
        lun: { date: dates[0], creneaux: [] },
        mar: { date: dates[1], creneaux: [] },
        mer: { date: dates[2], creneaux: [] },
        jeu: { date: dates[3], creneaux: [] },
        ven: { date: dates[4], creneaux: [] },
        sam: { date: dates[5], creneaux: [] },
        dim: { date: dates[6], creneaux: [] },
      };
    };

    setEntreprises((prev) => [entreprise, ...prev]);
    setEntrepriseSelectionneeId(entrepriseId);
    setAgents((prev) => [...nouveauxAgents, ...prev]);
    const planningParAgent = Object.fromEntries(nouveauxAgents.map((agent) => [agent.id, planningVide()]));
    for (const planningImporte of planningsImportes) {
      const agent = nouveauxAgents.find((candidat) => candidat.nomComplet.trim().toLowerCase() === planningImporte.agentNomComplet.trim().toLowerCase());
      if (!agent) continue;
      const jour = Object.keys(planningParAgent[agent.id]).find((jour) => planningParAgent[agent.id][jour as keyof SemainePlanning].date === planningImporte.date) as keyof SemainePlanning | undefined;
      if (!jour) continue;
      planningParAgent[agent.id][jour].creneaux.push({ heureDebut: planningImporte.heureDebut, heureFin: planningImporte.heureFin });
    }
    setPlannings((prev) => ({ ...prev, ...planningParAgent }));
    notifier("Entreprise « " + entreprise.nom + " » créée avec " + nouveauxAgents.length + " agent" + (nouveauxAgents.length > 1 ? "s" : "") + ".");
    try {
      const response = await fetch("/api/entreprises", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...entreprise,
          id: entrepriseId,
          agents: nouveauxAgents,
          plannings: planningParAgent,
        }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: string } | null;
        notifier(payload?.error ?? "L'entreprise n'a pas pu être enregistrée pour votre compte.", "warning");
        return false;
      }
      const payload = await response.json() as { entreprise?: Entreprise & { agents?: AgentComplet[]; plannings?: Record<string, SemainePlanning> } };
      if (payload.entreprise) {
        setEntreprises((prev) => prev.map((item) => item.id === entrepriseId ? { ...item, ...payload.entreprise } : item));
        const agentsServeur = (payload.entreprise.agents ?? nouveauxAgents).map((agent) => ({ ...agent, entrepriseId }));
        const planningsServeur = payload.entreprise.plannings ?? planningParAgent;
        setAgents((precedents) => {
          const ids = new Set(agentsServeur.map((agent) => agent.id));
          return [...agentsServeur, ...precedents.filter((agent) => !ids.has(agent.id))];
        });
        setPlannings((precedents) => ({ ...precedents, ...planningsServeur }));
      }
      return true;
    } catch {
      notifier("Entreprise créée localement. La synchronisation sera réessayée au retour de la connexion.", "warning");
      return false;
    }
  };

  const modifierConfigurationPaie = (
    agentId: string,
    salaireBaseMensuel: number | null,
    inclureHeuresSupDansPaie: boolean | null,
    primes: PrimeAgent[],
  ) => {
    const agent = agents.find((item) => item.id === agentId);
    if (agent && !entrepriseEstGerable(agent.entrepriseId)) {
      notifier("Cette entreprise est en consultation seule.", "error");
      return;
    }
    if (!agent) return;
    const agentsSuivants = agents.map((agent) => (
      agent.id === agentId
        ? { ...agent, salaireBaseMensuel, inclureHeuresSupDansPaie, primes: primes.map((prime) => ({ ...prime })) }
        : agent
    ));
    setAgents(agentsSuivants);
    void synchroniserDonneesEntreprise(agent.entrepriseId, { agents: agentsSuivants });
    notifier("Configuration de paie mise à jour.");
  };

  const modifierPlanningAgent = (
    agentId: string,
    jour: keyof SemainePlanning,
    creneaux: CreneauTravail[],
    heuresRealisees?: number | null,
    heuresRealiseesManuellement?: boolean,
    heuresRealiseesJour?: number | null,
    heuresRealiseesNuit?: number | null,
    heuresRealiseesJourManuellement?: boolean,
    heuresRealiseesNuitManuellement?: boolean,
  ) => {
    const agent = agents.find((item) => item.id === agentId);
    if (agent && !entrepriseEstGerable(agent.entrepriseId)) {
      notifier("Cette entreprise est en consultation seule.", "error");
      return;
    }
    const agentPlanning = plannings[agentId] || {
        lun: { date: "2026-07-27", creneaux: [] },
        mar: { date: "2026-07-28", creneaux: [] },
        mer: { date: "2026-07-29", creneaux: [] },
        jeu: { date: "2026-07-30", creneaux: [] },
        ven: { date: "2026-07-31", creneaux: [] },
        sam: { date: "2026-08-01", creneaux: [] },
        dim: { date: "2026-08-02", creneaux: [] },
      };
    const planningsSuivants = {
      ...plannings,
      [agentId]: {
        ...agentPlanning,
        [jour]: {
          ...agentPlanning[jour],
          creneaux,
          heuresRealisees: heuresRealisees === null ? undefined : heuresRealisees ?? agentPlanning[jour].heuresRealisees,
          heuresRealiseesManuellement: heuresRealisees === null ? undefined : heuresRealiseesManuellement ?? agentPlanning[jour].heuresRealiseesManuellement ?? false,
          heuresRealiseesJour: heuresRealisees === null || heuresRealiseesJour === null ? undefined : heuresRealiseesJour ?? agentPlanning[jour].heuresRealiseesJour,
          heuresRealiseesNuit: heuresRealisees === null || heuresRealiseesNuit === null ? undefined : heuresRealiseesNuit ?? agentPlanning[jour].heuresRealiseesNuit,
          heuresRealiseesJourManuellement: heuresRealisees === null || heuresRealiseesJour === null ? undefined : heuresRealiseesJourManuellement ?? agentPlanning[jour].heuresRealiseesJourManuellement ?? false,
          heuresRealiseesNuitManuellement: heuresRealisees === null || heuresRealiseesNuit === null ? undefined : heuresRealiseesNuitManuellement ?? agentPlanning[jour].heuresRealiseesNuitManuellement ?? false,
          creneauxHabituels: creneaux.length > 0 ? [...creneaux] : agentPlanning[jour].creneauxHabituels,
        },
      },
    };
    setPlannings(planningsSuivants);
    if (agent) void synchroniserDonneesEntreprise(agent.entrepriseId, { plannings: planningsSuivants });
  };

  const reinitialiserSemaine = (dateDebut: string, dateFin: string) => {
    if (!entrepriseEstGerable(entrepriseSelectionneeId)) {
      notifier("Cette entreprise est en consultation seule.", "error");
      return;
    }
    const nettoyerJour = (jourPlanning: SemainePlanning["lun"]) => (
      jourPlanning.date >= dateDebut && jourPlanning.date <= dateFin
        ? {
            ...jourPlanning,
            creneaux: [],
            heuresRealisees: undefined,
            heuresRealiseesManuellement: undefined,
            heuresRealiseesJour: undefined,
            heuresRealiseesNuit: undefined,
            heuresRealiseesJourManuellement: undefined,
            heuresRealiseesNuitManuellement: undefined,
            creneauxHabituels: jourPlanning.creneauxHabituels?.length
              ? jourPlanning.creneauxHabituels.map((creneau) => (
                creneau.heureDebut === "08:00" && creneau.heureFin === "16:00"
                  ? { ...HORAIRE_HABITUEL_PAR_DEFAUT[0] }
                  : { ...creneau }
              ))
              : HORAIRE_HABITUEL_PAR_DEFAUT.map((creneau) => ({ ...creneau })),
          }
        : jourPlanning
    );

    const planningsSuivants = Object.fromEntries(
      Object.entries(plannings).map(([agentId, planning]) => [
        agentId,
        {
          lun: nettoyerJour(planning.lun),
          mar: nettoyerJour(planning.mar),
          mer: nettoyerJour(planning.mer),
          jeu: nettoyerJour(planning.jeu),
          ven: nettoyerJour(planning.ven),
          sam: nettoyerJour(planning.sam),
          dim: nettoyerJour(planning.dim),
        },
      ]),
    );
    setPlannings(planningsSuivants);

    const suivisSuivants = Object.fromEntries(
      Object.entries(suivisJours).filter(([, suivi]) => suivi.date < dateDebut || suivi.date > dateFin),
    );
    setSuivisJours(suivisSuivants);
    void synchroniserDonneesEntreprise(entrepriseSelectionneeId, { plannings: planningsSuivants, suivisJours: suivisSuivants });
  };

  const ajouterJourFerie = (nom: string, date: string) => {
    if (!entrepriseEstGerable(entrepriseSelectionneeId)) {
      notifier("Cette entreprise est en consultation seule.", "error");
      return;
    }
    const nomPropre = nom.trim() || nomsJoursFeries2026[date] || `Jour férié (${date})`;
    const joursFeriesSuivants = joursFeries.includes(date) ? joursFeries : [...joursFeries, date].sort();
    // Un jour ajouté depuis le calendrier correspond à une déclaration
    // gouvernementale et bénéficie donc de la règle spéciale des jours fériés.
    const joursFeriesGouvernementSuivants = joursFeriesGouvernement.includes(date) ? joursFeriesGouvernement : [...joursFeriesGouvernement, date].sort();
    const nomsJoursFeriesSuivants = { ...nomsJoursFeries, [date]: nomPropre };
    setJoursFeries(joursFeriesSuivants);
    setJoursFeriesGouvernement(joursFeriesGouvernementSuivants);
    setNomsJoursFeries(nomsJoursFeriesSuivants);
    void synchroniserDonneesEntreprise(entrepriseSelectionneeId, { joursFeries: joursFeriesSuivants, joursFeriesGouvernement: joursFeriesGouvernementSuivants, nomsJoursFeries: nomsJoursFeriesSuivants });
    notifier("Jour férié ajouté au calendrier.");
  };

  const supprimerJourFerie = (date: string) => {
    if (!entrepriseEstGerable(entrepriseSelectionneeId)) {
      notifier("Cette entreprise est en consultation seule.", "error");
      return;
    }
    const joursFeriesSuivants = joursFeries.filter((d) => d !== date);
    const nomsJoursFeriesSuivants = { ...nomsJoursFeries };
    delete nomsJoursFeriesSuivants[date];
    const joursFeriesGouvernementSuivants = joursFeriesGouvernement.filter((d) => d !== date);
    setJoursFeries(joursFeriesSuivants);
    setNomsJoursFeries(nomsJoursFeriesSuivants);
    setJoursFeriesGouvernement(joursFeriesGouvernementSuivants);
    void synchroniserDonneesEntreprise(entrepriseSelectionneeId, { joursFeries: joursFeriesSuivants, joursFeriesGouvernement: joursFeriesGouvernementSuivants, nomsJoursFeries: nomsJoursFeriesSuivants });
    notifier("Jour férié supprimé du calendrier.");
  };

  const modifierSuiviJour = (
    agentId: string,
    date: string,
    statut: StatutSuiviJour,
    note: string,
    statutNuit?: StatutSuiviJour,
  ) => {
    const agent = agents.find((item) => item.id === agentId);
    if (agent && !entrepriseEstGerable(agent.entrepriseId)) {
      notifier("Cette entreprise est en consultation seule.", "error");
      return;
    }
    const maintenant = new Date().toISOString();
    const suivisSuivants = {
      ...suivisJours,
      [cleSuiviJour(agentId, date)]: {
        ...suivisJours[cleSuiviJour(agentId, date)],
        agentId,
        date,
        statut,
        statutNuit: statutNuit ?? suivisJours[cleSuiviJour(agentId, date)]?.statutNuit ?? "a_renseigner",
        note,
        modifieLe: maintenant,
      },
    };
    setSuivisJours(suivisSuivants);
    if (agent) void synchroniserDonneesEntreprise(agent.entrepriseId, { suivisJours: suivisSuivants });
  };

  const modifierReglesMajoration = async (nouvellesRegles: ReglesMajoration) => {
    const response = await fetch("/api/regles-majoration", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(nouvellesRegles),
    });

    if (!response.ok) {
      notifier("Seul l'administrateur peut modifier les règles de majoration.", "error");
      return false;
    }

    const payload = await response.json();
    setRegles(payload.regles as ReglesMajoration);
    notifier("Règles de majoration enregistrées.");
    return true;
  };

  const ajouterNotePeriode = (note: Omit<NotePeriode, "id">) => {
    if (!entrepriseEstGerable(entrepriseSelectionneeId)) {
      notifier("Cette entreprise est en consultation seule.", "error");
      return;
    }
    const notesSuivantes = [...notesPeriodes, { ...note, id: Date.now().toString() }].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut));
    setNotesPeriodes(notesSuivantes);
    void synchroniserDonneesEntreprise(entrepriseSelectionneeId, { notesPeriodes: notesSuivantes });
    notifier("Nouvelle note ajoutée au calendrier.");
  };

  const supprimerNotePeriode = (id: string) => {
    if (!entrepriseEstGerable(entrepriseSelectionneeId)) {
      notifier("Cette entreprise est en consultation seule.", "error");
      return;
    }
    const notesSuivantes = notesPeriodes.filter((note) => note.id !== id);
    setNotesPeriodes(notesSuivantes);
    void synchroniserDonneesEntreprise(entrepriseSelectionneeId, { notesPeriodes: notesSuivantes });
    notifier("Note supprimée.");
  };

  const notifier = (message: string, type: TypeNotification = "success") => {
    window.dispatchEvent(new Event("fipa:action-end"));
    setNotifications((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, message, type },
    ].slice(-5));
  };

  const fermerNotification = (id: string) => {
    setNotifications((prev) => prev.filter((notification) => notification.id !== id));
    void fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => undefined);
  };

  return (
    <DonneesContext.Provider
      value={{
        agents,
        agentsEntreprise,
        entreprises,
        entrepriseSelectionneeId,
        entrepriseSelectionnee,
        setEntrepriseSelectionneeId,
        rafraichirEntreprises,
        ajouterEntreprise,
        plannings,
        joursFeries,
        joursFeriesGouvernement,
        nomsJoursFeries,
        suivisJours,
        modifierSuiviJour,
        regles,
        modifierReglesMajoration,
        dateReference,
        setDateReference,
        notesPeriodes,
        ajouterNotePeriode,
        supprimerNotePeriode,
        notifications,
        notifier,
        fermerNotification,
        ajouterAgent,
        modifierConfigurationPaie,
        modifierPlanningAgent,
        reinitialiserSemaine,
        ajouterJourFerie,
        supprimerJourFerie,
      }}
    >
      {children}
    </DonneesContext.Provider>
  );
}

export function useDonnees() {
  const context = useContext(DonneesContext);
  if (!context) {
    throw new Error("useDonnees doit être utilisé à l'intérieur d'un DonneesProvider");
  }
  return context;
}
