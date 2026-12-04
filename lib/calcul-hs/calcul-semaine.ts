import {
  AgentPourCalcul,
  SemainePlanning,
  ResultatSemaine,
  RepartitionHeures,
  DetailHeuresSupParTaux,
} from "./types";
import { classifierHeuresJournee, estJourFerieOuDimanche } from "./classification-heures";
import { decouperHeuresSupJournee } from "./decoupage-jour-nuit";
import { REGLES_MAJORATION_PAR_DEFAUT, ReglesMajoration } from "./regles-majoration";

const JOURS_SEMAINE: (keyof SemainePlanning)[] = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];

function minutesDepuisMinuit(heure: string): number {
  const [heures, minutes] = heure.split(":").map(Number);
  return heures * 60 + (minutes || 0);
}

function heureDepuisMinutes(minutesAbsolues: number): string {
  const minutesDuJour = ((minutesAbsolues % (24 * 60)) + 24 * 60) % (24 * 60);
  const heures = Math.floor(minutesDuJour / 60);
  const minutes = minutesDuJour % 60;
  return `${String(heures).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/**
 * Limite les créneaux au nombre d'heures réellement effectué, en conservant
 * l'ordre chronologique afin de préserver la ventilation jour/nuit.
 */
function creneauxEffectivementRealises(
  creneaux: SemainePlanning["lun"]["creneaux"],
  heuresRealisees?: number,
  heuresRealiseesJour?: number,
  heuresRealiseesNuit?: number,
) {
  if (heuresRealiseesJour !== undefined && heuresRealiseesNuit !== undefined) {
    let minutesJourRestantes = Math.max(0, Math.round(heuresRealiseesJour * 60));
    let minutesNuitRestantes = Math.max(0, Math.round(heuresRealiseesNuit * 60));
    const minutesRetenues: number[] = [];

    for (const creneau of creneaux) {
      let debut = minutesDepuisMinuit(creneau.heureDebut);
      let fin = minutesDepuisMinuit(creneau.heureFin);
      if (fin <= debut) fin += 24 * 60;

      for (let minute = debut; minute < fin; minute += 1) {
        const minuteDuJour = minute % (24 * 60);
        const estJour = minuteDuJour >= 5 * 60 && minuteDuJour < 21 * 60;
        if (estJour && minutesJourRestantes > 0) {
          minutesRetenues.push(minute);
          minutesJourRestantes -= 1;
        } else if (!estJour && minutesNuitRestantes > 0) {
          minutesRetenues.push(minute);
          minutesNuitRestantes -= 1;
        }
      }
    }

    const segments: { debut: number; fin: number }[] = [];
    for (const minute of minutesRetenues) {
      const dernier = segments[segments.length - 1];
      if (dernier && dernier.fin === minute) {
        dernier.fin += 1;
      } else {
        segments.push({ debut: minute, fin: minute + 1 });
      }
    }

    return segments.map((segment) => ({
      heureDebut: heureDepuisMinutes(segment.debut),
      heureFin: heureDepuisMinutes(segment.fin),
    }));
  }

  if (heuresRealisees === undefined) return creneaux;

  let minutesRestantes = Math.max(0, Math.round(heuresRealisees * 60));
  return creneaux.flatMap((creneau) => {
    if (minutesRestantes <= 0) return [];

    const debut = minutesDepuisMinuit(creneau.heureDebut);
    let fin = minutesDepuisMinuit(creneau.heureFin);
    if (fin <= debut) fin += 24 * 60;

    const minutesDuCreneau = fin - debut;
    const minutesRetenues = Math.min(minutesRestantes, minutesDuCreneau);
    minutesRestantes -= minutesRetenues;

    if (minutesRetenues <= 0) return [];
    return [{
      heureDebut: creneau.heureDebut,
      heureFin: heureDepuisMinutes(debut + minutesRetenues),
    }];
  });
}

/**
 * Calcule les heures supplémentaires et leur répartition par taux selon la convention (Bénin, Art. 66).
 * Utilise l'allocation chronologique stricte pour les heures sup d'une journée mixte.
 * Fonction pure.
 */
export function calculerHeuresSupSemaine(
  agent: AgentPourCalcul,
  planning: SemainePlanning,
  joursFeries: string[],
  regles: ReglesMajoration = REGLES_MAJORATION_PAR_DEFAUT,
  joursFeriesGouvernement: string[] = [],
): ResultatSemaine {
  const seuil = agent.dureeReferenceSemaine;

  let cumulHeuresNonFerie = 0;
  const repartitionRealiseesTotale: RepartitionHeures = {
    jourOuvre: 0,
    nuitOuvre: 0,
    jourFerie: 0,
    nuitFerie: 0,
  };

  const repartitionSupTotale: RepartitionHeures = {
    jourOuvre: 0,
    nuitOuvre: 0,
    jourFerie: 0,
    nuitFerie: 0,
  };

  const cumulParJour: ResultatSemaine["cumulParJour"] = [];
  const repartitionSupParJour = new Map<string, RepartitionHeures & {
    jourOuvreTranche1: number;
    jourOuvreTranche2: number;
  }>();
  let heuresJourOuvreDejaAttribuees = 0;

  const enregistrerRepartitionSupJour = (date: string, repartition: RepartitionHeures) => {
    repartitionSupTotale.jourOuvre += repartition.jourOuvre;
    repartitionSupTotale.nuitOuvre += repartition.nuitOuvre;
    repartitionSupTotale.jourFerie += repartition.jourFerie;
    repartitionSupTotale.nuitFerie += repartition.nuitFerie;

    const heuresRestantesTranche1 = Math.max(
      0,
      regles.seuilHeuresTranche1JourOuvre - heuresJourOuvreDejaAttribuees,
    );
    const jourOuvreTranche1 = Math.min(heuresRestantesTranche1, repartition.jourOuvre);
    const jourOuvreTranche2 = Math.max(0, repartition.jourOuvre - jourOuvreTranche1);
    heuresJourOuvreDejaAttribuees += repartition.jourOuvre;

    repartitionSupParJour.set(date, {
      ...repartition,
      jourOuvreTranche1: Number(jourOuvreTranche1.toFixed(4)),
      jourOuvreTranche2: Number(jourOuvreTranche2.toFixed(4)),
    });
  };

  // Seuls les jours explicitement déclarés par le gouvernement sont sortis du
  // cumul chronologique normal. Les jours fériés de base restent fériés pour
  // leur taux lorsqu'ils sont déjà des HS, mais ne déclenchent pas de HS seuls.
  // Le dimanche n'est pas concerné par cette règle : il reste traité comme avant.
  const detailsJours = JOURS_SEMAINE.map((key) => {
    const jour = planning[key];
    const creneaux = creneauxEffectivementRealises(
      jour.creneaux,
      jour.heuresRealisees,
      jour.heuresRealiseesJour,
      jour.heuresRealiseesNuit,
    );
    const repartitionJour = classifierHeuresJournee(jour.date, creneaux, joursFeries);
    const totalJour =
      repartitionJour.jourOuvre +
      repartitionJour.nuitOuvre +
      repartitionJour.jourFerie +
      repartitionJour.nuitFerie;

    const estFerieDeclare = joursFeriesGouvernement.includes(jour.date);

    return {
      date: jour.date,
      creneaux,
      repartitionJour,
      totalJour,
      estFerieDeclare,
    };
  });

  const heuresFerieAutomatiques = Number(
    detailsJours
      .filter((detail) => detail.estFerieDeclare)
      .reduce((total, detail) => total + detail.totalJour, 0)
      .toFixed(4),
  );
  const seuilEffectif = Math.max(0, seuil - heuresFerieAutomatiques);
  const heuresRealiseesTotales = Number(
    detailsJours.reduce((total, detail) => total + detail.totalJour, 0).toFixed(4),
  );

  // Étape 1 : analyser chaque jour chronologiquement (Lun -> Dim).
  // Si un dimanche est aussi déclaré férié, la règle férié prime et le jour
  // est retiré du cumul normal comme tout autre jour férié déclaré.
  const detailsJourParJour = detailsJours.map((detail) => {
    const { date, creneaux, repartitionJour, totalJour, estFerieDeclare } = detail;

    if (estFerieDeclare) {
      repartitionRealiseesTotale.jourOuvre += repartitionJour.jourOuvre;
      repartitionRealiseesTotale.nuitOuvre += repartitionJour.nuitOuvre;
      repartitionRealiseesTotale.jourFerie += repartitionJour.jourFerie;
      repartitionRealiseesTotale.nuitFerie += repartitionJour.nuitFerie;

      cumulParJour.push({
        date,
        creneaux,
        heuresJour: Number(totalJour.toFixed(4)),
        heuresNormales: 0,
        heuresSupplementaires: Number(totalJour.toFixed(4)),
        heuresCumulees: Number(cumulHeuresNonFerie.toFixed(4)),
        depassementSeuil: Number(totalJour.toFixed(4)),
        repartitionHeuresSupplementaires: {
          jourOuvre: 0,
          nuitOuvre: 0,
          jourFerie: 0,
          nuitFerie: 0,
        },
        heuresSupJourOuvreTranche1: 0,
        heuresSupJourOuvreTranche2: 0,
      });

      return {
        date,
        creneaux,
        heuresNormalesCeJour: 0,
        heuresSupCeJour: totalJour,
        totalJour,
        estFerieDeclare,
        repartitionJour,
      };
    }

    const cumulAvant = cumulHeuresNonFerie;
    cumulHeuresNonFerie += totalJour;
    const cumulApres = cumulHeuresNonFerie;

    // Calcul de la part des heures de ce jour qui dépassent le seuil réglementaire
    let heuresNormalesCeJour = 0;
    let heuresSupCeJour = 0;

    if (cumulAvant >= seuilEffectif) {
      // Toutes les heures de ce jour sont des heures sup
      heuresSupCeJour = totalJour;
    } else if (cumulApres <= seuilEffectif) {
      // Toutes les heures de ce jour sont des heures normales
      heuresNormalesCeJour = totalJour;
    } else {
      // Le seuil est atteint au cours de cette journée
      heuresNormalesCeJour = seuilEffectif - cumulAvant;
      heuresSupCeJour = cumulApres - seuilEffectif;
    }

    // Les heures fériées étant exclues ci-dessus, ce cumul ne porte que sur
    // les jours non fériés et sert uniquement au franchissement du seuil.
    repartitionRealiseesTotale.jourOuvre += repartitionJour.jourOuvre;
    repartitionRealiseesTotale.nuitOuvre += repartitionJour.nuitOuvre;
    repartitionRealiseesTotale.jourFerie += repartitionJour.jourFerie;
    repartitionRealiseesTotale.nuitFerie += repartitionJour.nuitFerie;

    cumulParJour.push({
      date,
      creneaux,
      heuresJour: Number(totalJour.toFixed(4)),
      heuresNormales: Number(heuresNormalesCeJour.toFixed(4)),
      heuresSupplementaires: Number(heuresSupCeJour.toFixed(4)),
      heuresCumulees: Number(cumulApres.toFixed(4)),
      depassementSeuil: Number(heuresSupCeJour.toFixed(4)),
      repartitionHeuresSupplementaires: {
        jourOuvre: 0,
        nuitOuvre: 0,
        jourFerie: 0,
        nuitFerie: 0,
      },
      heuresSupJourOuvreTranche1: 0,
      heuresSupJourOuvreTranche2: 0,
    });

    return {
      date,
      creneaux,
      heuresNormalesCeJour,
      heuresSupCeJour,
      totalJour,
      estFerieDeclare,
      repartitionJour,
    };
  });

  // Étape 2 : Répartition chronologique stricte des heures sup par catégorie
  for (const detail of detailsJourParJour) {
    if (detail.heuresSupCeJour <= 0 || detail.totalJour <= 0) continue;

    const estFerieOuDim = estJourFerieOuDimanche(detail.date, joursFeries);

    // Un jour férié gouvernemental est automatiquement entièrement en HS. Il ne
    // passe jamais par les tranches jour ouvré 12%/35%.
    if (detail.estFerieDeclare) {
      enregistrerRepartitionSupJour(detail.date, {
        jourOuvre: 0,
        nuitOuvre: 0,
        jourFerie: detail.repartitionJour.jourFerie,
        nuitFerie: detail.repartitionJour.nuitFerie,
      });
      continue;
    }

    let repartitionSupJour: RepartitionHeures = {
      jourOuvre: 0,
      nuitOuvre: 0,
      jourFerie: 0,
      nuitFerie: 0,
    };

    // Si toutes les heures du jour sont des sup (heuresNormalesCeJour == 0),
    // alors la répartition jour/nuit des sup est simplement la répartition totale du jour.
    if (detail.heuresNormalesCeJour <= 0) {
      const repJour = classifierHeuresJournee(detail.date, detail.creneaux, joursFeries);
      if (estFerieOuDim) {
        repartitionSupJour = {
          jourOuvre: 0,
          nuitOuvre: 0,
          jourFerie: repJour.jourFerie,
          nuitFerie: repJour.nuitFerie,
        };
      } else {
        repartitionSupJour = {
          jourOuvre: repJour.jourOuvre,
          nuitOuvre: repJour.nuitOuvre,
          jourFerie: 0,
          nuitFerie: 0,
        };
      }
    } else {
      // Le seuil a été franchi au cours de la journée : 
      // Les heures sup correspondent strictement à la portion FINALE (chronologique) des créneaux.
      const { heuresJour, heuresNuit } = decouperHeuresSupJournee(
        detail.creneaux,
        detail.heuresNormalesCeJour
      );

      if (estFerieOuDim) {
        repartitionSupJour = {
          jourOuvre: 0,
          nuitOuvre: 0,
          jourFerie: heuresJour,
          nuitFerie: heuresNuit,
        };
      } else {
        repartitionSupJour = {
          jourOuvre: heuresJour,
          nuitOuvre: heuresNuit,
          jourFerie: 0,
          nuitFerie: 0,
        };
      }
    }

    enregistrerRepartitionSupJour(detail.date, repartitionSupJour);
  }

  for (const cumul of cumulParJour) {
    const repartition = repartitionSupParJour.get(cumul.date) ?? {
      jourOuvre: 0,
      nuitOuvre: 0,
      jourFerie: 0,
      nuitFerie: 0,
      jourOuvreTranche1: 0,
      jourOuvreTranche2: 0,
    };
    cumul.repartitionHeuresSupplementaires = {
      jourOuvre: Number(repartition.jourOuvre.toFixed(4)),
      nuitOuvre: Number(repartition.nuitOuvre.toFixed(4)),
      jourFerie: Number(repartition.jourFerie.toFixed(4)),
      nuitFerie: Number(repartition.nuitFerie.toFixed(4)),
    };
    cumul.heuresSupJourOuvreTranche1 = repartition.jourOuvreTranche1;
    cumul.heuresSupJourOuvreTranche2 = repartition.jourOuvreTranche2;
  }

  // Arrondir proprement les totaux HS
  const totalJourOuvreSup = Number(repartitionSupTotale.jourOuvre.toFixed(4));
  const totalNuitOuvreSup = Number(repartitionSupTotale.nuitOuvre.toFixed(4));
  const totalJourFerieSup = Number(repartitionSupTotale.jourFerie.toFixed(4));
  const totalNuitFerieSup = Number(repartitionSupTotale.nuitFerie.toFixed(4));

  const heuresSupplementairesTotales = Number(
    (totalJourOuvreSup + totalNuitOuvreSup + totalJourFerieSup + totalNuitFerieSup).toFixed(4)
  );

  // Étape 3 : Application de la grille de majoration sur les heures sup
  const detailsParTaux: DetailHeuresSupParTaux[] = [];

  // 1. Jour ouvré : les 8 premières heures à 12%, au-delà à 35%
  if (totalJourOuvreSup > 0) {
    const part12 = Math.min(regles.seuilHeuresTranche1JourOuvre, totalJourOuvreSup);
    const part35 = Math.max(0, totalJourOuvreSup - regles.seuilHeuresTranche1JourOuvre);

    if (part12 > 0) {
      detailsParTaux.push({
        taux: regles.tauxJourOuvreTranche1,
        libelle: `HS Jour ouvré (${regles.tauxJourOuvreTranche1}%)`,
        categorie: "jourOuvre",
        nombreHeures: Number(part12.toFixed(4)),
      });
    }
    if (part35 > 0) {
      detailsParTaux.push({
        taux: regles.tauxJourOuvreTranche2,
        libelle: `HS Jour ouvré au-delà de ${regles.seuilHeuresTranche1JourOuvre}h (${regles.tauxJourOuvreTranche2}%)`,
        categorie: "jourOuvre",
        nombreHeures: Number(part35.toFixed(4)),
      });
    }
  }

  // 2. Nuit ouvré : 50%
  if (totalNuitOuvreSup > 0) {
    detailsParTaux.push({
      taux: regles.tauxNuitOuvre,
      libelle: `HS Nuit ouvré (${regles.tauxNuitOuvre}%)`,
      categorie: "nuitOuvre",
      nombreHeures: totalNuitOuvreSup,
    });
  }

  // 3. Jour dimanche-férié : 50%
  if (totalJourFerieSup > 0) {
    detailsParTaux.push({
      taux: regles.tauxJourFerie,
      libelle: `HS Jour dimanche/férié (${regles.tauxJourFerie}%)`,
      categorie: "jourFerie",
      nombreHeures: totalJourFerieSup,
    });
  }

  // 4. Nuit dimanche-férié : 100%
  if (totalNuitFerieSup > 0) {
    detailsParTaux.push({
      taux: regles.tauxNuitFerie,
      libelle: `HS Nuit dimanche/férié (${regles.tauxNuitFerie}%)`,
      categorie: "nuitFerie",
      nombreHeures: totalNuitFerieSup,
    });
  }

  let indexTrancheJourOuvre = 0;
  const detailsParTauxConfigures = detailsParTaux.map((detail) => {
    if (detail.categorie === "jourOuvre") {
      const tranche = indexTrancheJourOuvre;
      indexTrancheJourOuvre += 1;
      return {
        ...detail,
        taux: tranche === 0 ? regles.tauxJourOuvreTranche1 : regles.tauxJourOuvreTranche2,
        libelle:
          tranche === 0
            ? `HS Jour ouvré (${regles.tauxJourOuvreTranche1}%)`
            : `HS Jour ouvré au-delà de ${regles.seuilHeuresTranche1JourOuvre}h (${regles.tauxJourOuvreTranche2}%)`,
      };
    }

    const libellesParCategorie = {
      jourOuvre: detail.libelle,
      nuitOuvre: `HS Nuit ouvré (${regles.tauxNuitOuvre}%)`,
      jourFerie: `HS Jour dimanche/férié (${regles.tauxJourFerie}%)`,
      nuitFerie: `HS Nuit dimanche/férié (${regles.tauxNuitFerie}%)`,
    };

    return {
      ...detail,
      taux: regles[
        detail.categorie === "nuitOuvre"
          ? "tauxNuitOuvre"
          : detail.categorie === "jourFerie"
            ? "tauxJourFerie"
            : "tauxNuitFerie"
      ],
      libelle: libellesParCategorie[detail.categorie],
    };
  });

  return {
    agentId: agent.id,
    heuresRealiseesTotales,
    seuilReglementaire: seuil,
    seuilEffectif,
    heuresFerieAutomatiques,
    heuresSupplementairesTotales,
    repartitionHeuresRealisees: {
      jourOuvre: Number(repartitionRealiseesTotale.jourOuvre.toFixed(4)),
      nuitOuvre: Number(repartitionRealiseesTotale.nuitOuvre.toFixed(4)),
      jourFerie: Number(repartitionRealiseesTotale.jourFerie.toFixed(4)),
      nuitFerie: Number(repartitionRealiseesTotale.nuitFerie.toFixed(4)),
    },
    repartitionHeuresSupplementaires: {
      jourOuvre: totalJourOuvreSup,
      nuitOuvre: totalNuitOuvreSup,
      jourFerie: totalJourFerieSup,
      nuitFerie: totalNuitFerieSup,
    },
    detailsParTaux: detailsParTauxConfigures,
    cumulParJour,
  };
}
