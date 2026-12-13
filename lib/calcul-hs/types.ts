export type TypeRegime = "Standard" | "Equivalence";

export type JourSemaine = "lun" | "mar" | "mer" | "jeu" | "ven" | "sam" | "dim";

export const JOURS_SEMAINE: JourSemaine[] = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];

export interface AgentPourCalcul {
  id: string;
  nomComplet: string;
  regime: TypeRegime;
  dureeReferenceSemaine: number; // ex: 40 ou 46
}

export interface CreneauTravail {
  heureDebut: string; // "HH:MM", ex: "08:00"
  heureFin: string;   // "HH:MM", ex: "16:00"
}

export interface JourPlanning {
  date: string;       // "YYYY-MM-DD"
  creneaux: CreneauTravail[];
  /** Ajustement facultatif lorsque l'agent n'a pas effectué toute la durée des créneaux. */
  heuresRealisees?: number;
  /** Indique que le total réalisé a été forcé par le comptable. */
  heuresRealiseesManuellement?: boolean;
  /** Ventilation du temps reellement effectue entre jour et nuit. */
  heuresRealiseesJour?: number;
  heuresRealiseesNuit?: number;
  /** Indique quelle partie de la ventilation a ete forcee par le comptable. */
  heuresRealiseesJourManuellement?: boolean;
  heuresRealiseesNuitManuellement?: boolean;
  /** Horaire habituel conservé après la clôture d'une semaine. */
  creneauxHabituels?: CreneauTravail[];
}

export type SemainePlanning = {
  lun: JourPlanning;
  mar: JourPlanning;
  mer: JourPlanning;
  jeu: JourPlanning;
  ven: JourPlanning;
  sam: JourPlanning;
  dim: JourPlanning;
};

export type CategorieHeure = 
  | "jourOuvre" 
  | "nuitOuvre" 
  | "jourFerie" 
  | "nuitFerie";

/** Origine métier de la date réelle d'un segment de travail. */
export type OrigineHeure =
  | "dimanche"
  | "ferie_declare"
  | "ferie_calendrier"
  | "ouvre";

export type PeriodeHeure = "jour" | "nuit";

/** Segment découpé selon sa date calendaire réelle et sa période jour/nuit. */
export interface SegmentHeureReelle {
  datePlanning: string;
  dateReelle: string;
  heureDebut: string;
  heureFin: string;
  heures: number;
  periode: PeriodeHeure;
  categorie: CategorieHeure;
  origine: OrigineHeure;
  heuresNormales: number;
  heuresSupplementaires: number;
  taux?: number;
  tranche?: 1 | 2;
  explication?: string;
}

export interface RepartitionHeures {
  jourOuvre: number;
  nuitOuvre: number;
  jourFerie: number;
  nuitFerie: number;
}

export interface DetailHeuresSupParTaux {
  taux: number; // 12, 35, 50, 100
  libelle: string;
  categorie: CategorieHeure;
  nombreHeures: number;
}

export interface ResultatSemaine {
  agentId: string;
  heuresRealiseesTotales: number;
  seuilReglementaire: number;
  seuilEffectif: number;
  heuresFerieAutomatiques: number;
  heuresSupplementairesTotales: number;
  repartitionHeuresRealisees: RepartitionHeures;
  repartitionHeuresSupplementaires: RepartitionHeures;
  detailsParTaux: DetailHeuresSupParTaux[];
  cumulParJour: {
    date: string;
    creneaux: CreneauTravail[];
    heuresJour: number;
    heuresNormales: number;
    heuresSupplementaires: number;
    heuresCumulees: number;
    depassementSeuil: number;
    repartitionHeuresSupplementaires: RepartitionHeures;
    heuresSupJourOuvreTranche1: number;
    heuresSupJourOuvreTranche2: number;
    /** Détail réel utilisé par l'audit : date, période, origine et taux. */
    segmentsReels?: SegmentHeureReelle[];
  }[];
}
