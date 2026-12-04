"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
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

interface DonneesContextType {
  agents: AgentComplet[];
  agentsEntreprise: AgentComplet[];
  entreprises: Entreprise[];
  entrepriseSelectionneeId: string;
  entrepriseSelectionnee: Entreprise | undefined;
  setEntrepriseSelectionneeId: (id: string) => void;
  ajouterEntreprise: (entreprise: Omit<Entreprise, "id">, agents: AgentCreationInput[]) => void;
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

  const entrepriseSelectionnee = entreprises.find((entreprise) => entreprise.id === entrepriseSelectionneeId);
  const agentsEntreprise = agents.filter((agent) => agent.entrepriseId === entrepriseSelectionneeId);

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

    setAgents((prev) => [nouvelAgent, ...prev]);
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
    setPlannings((prev) => ({
      ...prev,
      [id]: planningVide,
    }));
  };

  const ajouterEntreprise = (nouvelle: Omit<Entreprise, "id">, agentsNouveaux: AgentCreationInput[]) => {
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
    const planningVide = (): SemainePlanning => ({
      lun: { date: "2026-07-27", creneaux: [] },
      mar: { date: "2026-07-28", creneaux: [] },
      mer: { date: "2026-07-29", creneaux: [] },
      jeu: { date: "2026-07-30", creneaux: [] },
      ven: { date: "2026-07-31", creneaux: [] },
      sam: { date: "2026-08-01", creneaux: [] },
      dim: { date: "2026-08-02", creneaux: [] },
    });

    setEntreprises((prev) => [entreprise, ...prev]);
    setEntrepriseSelectionneeId(entrepriseId);
    setAgents((prev) => [...nouveauxAgents, ...prev]);
    setPlannings((prev) => ({
      ...prev,
      ...Object.fromEntries(nouveauxAgents.map((agent) => [agent.id, planningVide()])),
    }));
    notifier("Entreprise « " + entreprise.nom + " » créée avec " + nouveauxAgents.length + " agent" + (nouveauxAgents.length > 1 ? "s" : "") + ".");
  };

  const modifierConfigurationPaie = (
    agentId: string,
    salaireBaseMensuel: number | null,
    inclureHeuresSupDansPaie: boolean | null,
    primes: PrimeAgent[],
  ) => {
    setAgents((prev) => prev.map((agent) => (
      agent.id === agentId
        ? { ...agent, salaireBaseMensuel, inclureHeuresSupDansPaie, primes: primes.map((prime) => ({ ...prime })) }
        : agent
    )));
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
    setPlannings((prev) => {
      const agentPlanning = prev[agentId] || {
        lun: { date: "2026-07-27", creneaux: [] },
        mar: { date: "2026-07-28", creneaux: [] },
        mer: { date: "2026-07-29", creneaux: [] },
        jeu: { date: "2026-07-30", creneaux: [] },
        ven: { date: "2026-07-31", creneaux: [] },
        sam: { date: "2026-08-01", creneaux: [] },
        dim: { date: "2026-08-02", creneaux: [] },
      };
      return {
        ...prev,
        [agentId]: {
          ...agentPlanning,
          [jour]: {
            ...agentPlanning[jour],
            creneaux,
            heuresRealisees: heuresRealisees === null
              ? undefined
              : heuresRealisees ?? agentPlanning[jour].heuresRealisees,
            heuresRealiseesManuellement: heuresRealisees === null
              ? undefined
              : heuresRealiseesManuellement ?? agentPlanning[jour].heuresRealiseesManuellement ?? false,
            heuresRealiseesJour: heuresRealisees === null || heuresRealiseesJour === null
              ? undefined
              : heuresRealiseesJour ?? agentPlanning[jour].heuresRealiseesJour,
            heuresRealiseesNuit: heuresRealisees === null || heuresRealiseesNuit === null
              ? undefined
              : heuresRealiseesNuit ?? agentPlanning[jour].heuresRealiseesNuit,
            heuresRealiseesJourManuellement: heuresRealisees === null || heuresRealiseesJour === null
              ? undefined
              : heuresRealiseesJourManuellement ?? agentPlanning[jour].heuresRealiseesJourManuellement ?? false,
            heuresRealiseesNuitManuellement: heuresRealisees === null || heuresRealiseesNuit === null
              ? undefined
              : heuresRealiseesNuitManuellement ?? agentPlanning[jour].heuresRealiseesNuitManuellement ?? false,
            creneauxHabituels: creneaux.length > 0
              ? [...creneaux]
              : agentPlanning[jour].creneauxHabituels,
          },
        },
      };
    });
  };

  const reinitialiserSemaine = (dateDebut: string, dateFin: string) => {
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

    setPlannings((prev) => Object.fromEntries(
      Object.entries(prev).map(([agentId, planning]) => [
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
    ));

    setSuivisJours((prev) => Object.fromEntries(
      Object.entries(prev).filter(([, suivi]) => suivi.date < dateDebut || suivi.date > dateFin),
    ));
  };

  const ajouterJourFerie = (nom: string, date: string) => {
    const nomPropre = nom.trim() || nomsJoursFeries2026[date] || `Jour férié (${date})`;
    setJoursFeries((prev) => {
      if (prev.includes(date)) return prev;
      return [...prev, date].sort();
    });
    // Un jour ajouté depuis le calendrier correspond à une déclaration
    // gouvernementale et bénéficie donc de la règle spéciale des jours fériés.
    setJoursFeriesGouvernement((prev) => (prev.includes(date) ? prev : [...prev, date].sort()));
    setNomsJoursFeries((prev) => ({ ...prev, [date]: nomPropre }));
    notifier("Jour férié ajouté au calendrier.");
  };

  const supprimerJourFerie = (date: string) => {
    setJoursFeries((prev) => prev.filter((d) => d !== date));
    setNomsJoursFeries((prev) => {
      const suivant = { ...prev };
      delete suivant[date];
      return suivant;
    });
    setJoursFeriesGouvernement((prev) => prev.filter((d) => d !== date));
    notifier("Jour férié supprimé du calendrier.");
  };

  const modifierSuiviJour = (
    agentId: string,
    date: string,
    statut: StatutSuiviJour,
    note: string,
    statutNuit?: StatutSuiviJour,
  ) => {
    const maintenant = new Date().toISOString();
    setSuivisJours((prev) => ({
      ...prev,
      [cleSuiviJour(agentId, date)]: {
        ...prev[cleSuiviJour(agentId, date)],
        agentId,
        date,
        statut,
        statutNuit: statutNuit ?? prev[cleSuiviJour(agentId, date)]?.statutNuit ?? "a_renseigner",
        note,
        modifieLe: maintenant,
      },
    }));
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
    setNotesPeriodes((prev) => [...prev, { ...note, id: Date.now().toString() }].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut)));
    notifier("Nouvelle note ajoutée au calendrier.");
  };

  const supprimerNotePeriode = (id: string) => {
    setNotesPeriodes((prev) => prev.filter((note) => note.id !== id));
    notifier("Note supprimée.");
  };

  const notifier = (message: string, type: TypeNotification = "success") => {
    setNotifications((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, message, type },
    ].slice(-5));
  };

  const fermerNotification = (id: string) => {
    setNotifications((prev) => prev.filter((notification) => notification.id !== id));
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
