import {
  AgentPourCalcul,
  CategorieHeure,
  CreneauTravail,
  DetailHeuresSupParTaux,
  OrigineHeure,
  PeriodeHeure,
  RepartitionHeures,
  ResultatSemaine,
  SegmentHeureReelle,
  SemainePlanning,
} from "./types";
import { REGLES_MAJORATION_PAR_DEFAUT, ReglesMajoration } from "./regles-majoration";

const JOURS_SEMAINE: (keyof SemainePlanning)[] = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
const MINUTES_PAR_JOUR = 24 * 60;
const DEBUT_JOUR = 5 * 60;
const DEBUT_NUIT = 21 * 60;

function minutesDepuisMinuit(heure: string): number {
  const [heures, minutes] = heure.split(":").map(Number);
  return heures * 60 + (minutes || 0);
}
function heureDepuisMinutes(minutesAbsolues: number): string {
  const minutesDuJour = ((minutesAbsolues % MINUTES_PAR_JOUR) + MINUTES_PAR_JOUR) % MINUTES_PAR_JOUR;
  const heures = Math.floor(minutesDuJour / 60);
  const minutes = minutesDuJour % 60;
  return `${String(heures).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function dateLocaleDepuisISO(dateISO: string): Date {
  const [annee, mois, jour] = dateISO.split("-").map(Number);
  return new Date(annee, mois - 1, jour);
}

function dateISODepuisDateLocale(date: Date): string {
  return [
    String(date.getFullYear()).padStart(4, "0"),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

/** La date est volontairement calculée en heure locale : aucune conversion UTC. */
function ajouterJoursLocaux(dateISO: string, nombreDeJours: number): string {
  const date = dateLocaleDepuisISO(dateISO);
  date.setDate(date.getDate() + nombreDeJours);
  return dateISODepuisDateLocale(date);
}

function estDimanche(dateISO: string): boolean {
  return dateLocaleDepuisISO(dateISO).getDay() === 0;
}

function periodePourMinute(minuteDuJour: number): PeriodeHeure {
  return minuteDuJour >= DEBUT_JOUR && minuteDuJour < DEBUT_NUIT ? "jour" : "nuit";
}

function categorieEtOrigine(
  dateReelle: string,
  joursFeries: string[],
  joursFeriesGouvernement: string[],
  periode: PeriodeHeure,
): { categorie: CategorieHeure; origine: OrigineHeure } {
  const estFerieGouvernement = joursFeriesGouvernement.includes(dateReelle);
  const estDimancheReel = estDimanche(dateReelle);
  const estFerieCalendrier = joursFeries.includes(dateReelle);

  // Priorité métier : un férié gouvernemental déclaré prime même si la date est
  // aussi un dimanche. Le dimanche garde ensuite sa classification propre.
  if (estFerieGouvernement || estDimancheReel || estFerieCalendrier) {
    return {
      categorie: periode === "jour" ? "jourFerie" : "nuitFerie",
      origine: estFerieGouvernement
        ? "ferie_declare"
        : estDimancheReel
          ? "dimanche"
          : "ferie_calendrier",
    };
  }

  return {
    categorie: periode === "jour" ? "jourOuvre" : "nuitOuvre",
    origine: "ouvre",
  };
}

interface SegmentBrut {
  datePlanning: string;
  dateReelle: string;
  minuteDebut: number;
  minuteFin: number;
  heures: number;
  periode: PeriodeHeure;
  categorie: CategorieHeure;
  origine: OrigineHeure;
  ordreDebut: number;
}

interface CreneauEffectif extends CreneauTravail {
  debutAbsolu: number;
  finAbsolu: number;
}

interface AllocationSegment extends SegmentBrut {
  minutesNormales: number;
  minutesSupplementaires: number;
  cumulApresMinutes: number;
}

/**
 * Applique d'abord les éventuelles corrections manuelles du comptable, en
 * conservant l'ordre et la ventilation jour/nuit du planning.
 */
function creneauxEffectivementRealises(
  creneaux: CreneauTravail[],
  heuresRealisees?: number,
  heuresRealiseesJour?: number,
  heuresRealiseesNuit?: number,
): CreneauEffectif[] {
  if (heuresRealiseesJour !== undefined && heuresRealiseesNuit !== undefined) {
    let minutesJourRestantes = Math.max(0, Math.round(heuresRealiseesJour * 60));
    let minutesNuitRestantes = Math.max(0, Math.round(heuresRealiseesNuit * 60));
    const minutesRetenues: number[] = [];

    for (const creneau of creneaux) {
      const debut = minutesDepuisMinuit(creneau.heureDebut);
      let fin = minutesDepuisMinuit(creneau.heureFin);
      if (fin <= debut) fin += MINUTES_PAR_JOUR;

      for (let minute = debut; minute < fin; minute += 1) {
        const estJour = periodePourMinute(minute % MINUTES_PAR_JOUR) === "jour";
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
      if (dernier && dernier.fin === minute) dernier.fin += 1;
      else segments.push({ debut: minute, fin: minute + 1 });
    }

    return segments.map((segment) => ({
      heureDebut: heureDepuisMinutes(segment.debut),
      heureFin: heureDepuisMinutes(segment.fin),
      debutAbsolu: segment.debut,
      finAbsolu: segment.fin,
    }));
  }

  if (heuresRealisees === undefined) {
    return creneaux.map((creneau) => {
      const debutAbsolu = minutesDepuisMinuit(creneau.heureDebut);
      let finAbsolu = minutesDepuisMinuit(creneau.heureFin);
      if (finAbsolu <= debutAbsolu) finAbsolu += MINUTES_PAR_JOUR;
      return { ...creneau, debutAbsolu, finAbsolu };
    });
  }

  let minutesRestantes = Math.max(0, Math.round(heuresRealisees * 60));
  return creneaux.flatMap((creneau) => {
    if (minutesRestantes <= 0) return [];
    const debut = minutesDepuisMinuit(creneau.heureDebut);
    let fin = minutesDepuisMinuit(creneau.heureFin);
    if (fin <= debut) fin += MINUTES_PAR_JOUR;
    const minutesRetenues = Math.min(minutesRestantes, fin - debut);
    minutesRestantes -= minutesRetenues;
    if (minutesRetenues <= 0) return [];
    return [{
      heureDebut: creneau.heureDebut,
      heureFin: heureDepuisMinutes(debut + minutesRetenues),
      debutAbsolu: debut,
      finAbsolu: debut + minutesRetenues,
    }];
  });
}

/**
 * Découpe un créneau à minuit puis à chaque limite jour/nuit. Les minutes
 * restent dans la semaine du jour de début du créneau.
 */
function decouperSelonDateReelle(
  datePlanning: string,
  indexJourPlanning: number,
  creneaux: CreneauEffectif[],
  joursFeries: string[],
  joursFeriesGouvernement: string[],
): SegmentBrut[] {
  const segments: SegmentBrut[] = [];

  for (const creneau of creneaux) {
    const debut = creneau.debutAbsolu;
    const fin = creneau.finAbsolu;

    let enCours: { debut: number; fin: number; dateReelle: string; periode: PeriodeHeure } | null = null;
    const enregistrer = () => {
      if (!enCours) return;
      const minuteDebut = enCours.debut % MINUTES_PAR_JOUR;
      const minuteFin = enCours.fin % MINUTES_PAR_JOUR || MINUTES_PAR_JOUR;
      const classification = categorieEtOrigine(enCours.dateReelle, joursFeries, joursFeriesGouvernement, enCours.periode);
      segments.push({
        datePlanning,
        dateReelle: enCours.dateReelle,
        minuteDebut,
        minuteFin,
        heures: (enCours.fin - enCours.debut) / 60,
        periode: enCours.periode,
        categorie: classification.categorie,
        origine: classification.origine,
        ordreDebut: indexJourPlanning * MINUTES_PAR_JOUR + enCours.debut,
      });
      enCours = null;
    };

    for (let minute = debut; minute < fin; minute += 1) {
      const dateReelle = ajouterJoursLocaux(datePlanning, Math.floor(minute / MINUTES_PAR_JOUR));
      const periode = periodePourMinute(minute % MINUTES_PAR_JOUR);
      if (enCours && enCours.fin === minute && enCours.dateReelle === dateReelle && enCours.periode === periode) {
        enCours.fin += 1;
      } else {
        enregistrer();
        enCours = { debut: minute, fin: minute + 1, dateReelle, periode };
      }
    }
    enregistrer();
  }

  return segments;
}

function repartitionVide(): RepartitionHeures {
  return { jourOuvre: 0, nuitOuvre: 0, jourFerie: 0, nuitFerie: 0 };
}

function ajouterRepartition(cible: RepartitionHeures, categorie: CategorieHeure, heures: number) {
  cible[categorie] += heures;
}

function explicationPourSegment(origine: OrigineHeure, estSupplementaire: boolean, heuresFerieAutomatiques: number): string {
  if (origine === "ferie_declare") {
    return `Férié déclaré par le gouvernement : heures retirées du cumul, seuil réduit de ${Number(heuresFerieAutomatiques.toFixed(4))} h.`;
  }
  if (origine === "dimanche") {
    return estSupplementaire
      ? "Dimanche : heures conservées dans le cumul normal, puis classées HS après franchissement du seuil."
      : "Dimanche : heures conservées dans le cumul normal.";
  }
  if (origine === "ferie_calendrier") {
    return estSupplementaire
      ? "Férié du calendrier non déclaré : taux dimanche/férié appliqué, sans règle spéciale de seuil."
      : "Férié du calendrier non déclaré : pas de règle spéciale, les heures restent dans le cumul normal.";
  }
  return estSupplementaire
    ? "Jour ouvré : heures classées HS après franchissement du seuil."
    : "Jour ouvré : heures normales dans le cumul hebdomadaire.";
}

function tauxPourCategorie(categorie: CategorieHeure, tranche: 1 | 2 | undefined, regles: ReglesMajoration): number | undefined {
  if (categorie === "jourOuvre") return tranche === 1 ? regles.tauxJourOuvreTranche1 : regles.tauxJourOuvreTranche2;
  if (categorie === "nuitOuvre") return regles.tauxNuitOuvre;
  if (categorie === "jourFerie") return regles.tauxJourFerie;
  return regles.tauxNuitFerie;
}

/**
 * Cumul hebdomadaire chronologique avec classification sur la date réelle.
 * Un férié gouvernemental est le seul cas sorti du cumul normal.
 */
export function calculerHeuresSupSemaine(
  agent: AgentPourCalcul,
  planning: SemainePlanning,
  joursFeries: string[],
  regles: ReglesMajoration = REGLES_MAJORATION_PAR_DEFAUT,
  joursFeriesGouvernement: string[] = [],
): ResultatSemaine {
  const tousLesSegments: SegmentBrut[] = [];
  const creneauxEffectifsParJour = new Map<string, CreneauTravail[]>();

  JOURS_SEMAINE.forEach((key, index) => {
    const jour = planning[key];
    const creneauxEffectifs = creneauxEffectivementRealises(jour.creneaux, jour.heuresRealisees, jour.heuresRealiseesJour, jour.heuresRealiseesNuit);
    creneauxEffectifsParJour.set(jour.date, creneauxEffectifs.map(({ heureDebut, heureFin }) => ({ heureDebut, heureFin })));
    tousLesSegments.push(...decouperSelonDateReelle(jour.date, index, creneauxEffectifs, joursFeries, joursFeriesGouvernement));
  });

  tousLesSegments.sort((a, b) => a.ordreDebut - b.ordreDebut);
  const repartitionRealiseesTotale = repartitionVide();
  let heuresFerieAutomatiques = 0;
  for (const segment of tousLesSegments) {
    ajouterRepartition(repartitionRealiseesTotale, segment.categorie, segment.heures);
    if (segment.origine === "ferie_declare") heuresFerieAutomatiques += segment.heures;
  }
  heuresFerieAutomatiques = Number(heuresFerieAutomatiques.toFixed(4));

  const heuresRealiseesTotales = Number(tousLesSegments.reduce((total, segment) => total + segment.heures, 0).toFixed(4));
  const seuilReglementaire = agent.dureeReferenceSemaine;
  const seuilEffectif = Math.max(0, seuilReglementaire - heuresFerieAutomatiques);
  const seuilEffectifMinutes = Math.max(0, Math.round(seuilEffectif * 60));

  let cumulNonFerieMinutes = 0;
  const allocations: AllocationSegment[] = tousLesSegments.map((segment) => {
    const minutesTotales = Math.round(segment.heures * 60);
    const estFerieDeclare = segment.origine === "ferie_declare";
    const minutesNormales = estFerieDeclare ? 0 : Math.min(minutesTotales, Math.max(0, seuilEffectifMinutes - cumulNonFerieMinutes));
    const minutesSupplementaires = minutesTotales - minutesNormales;
    if (!estFerieDeclare) cumulNonFerieMinutes += minutesTotales;
    return { ...segment, minutesNormales, minutesSupplementaires, cumulApresMinutes: cumulNonFerieMinutes };
  });

  const repartitionSupTotale = repartitionVide();
  const segmentsReelsParJour = new Map<string, SegmentHeureReelle[]>();
  const repartitionSupParJour = new Map<string, RepartitionHeures>();
  const tranchesParJour = new Map<string, { tranche1: number; tranche2: number }>();
  let heuresJourOuvreSupDejaAttribueesMinutes = 0;

  const ajouterSegmentAudit = (datePlanning: string, segment: SegmentHeureReelle) => {
    const liste = segmentsReelsParJour.get(datePlanning) ?? [];
    liste.push(segment);
    segmentsReelsParJour.set(datePlanning, liste);
  };

  for (const allocation of allocations) {
    let offsetMinutes = 0;
    if (allocation.minutesNormales > 0) {
      const heuresNormales = allocation.minutesNormales / 60;
      ajouterSegmentAudit(allocation.datePlanning, {
        datePlanning: allocation.datePlanning,
        dateReelle: allocation.dateReelle,
        heureDebut: heureDepuisMinutes(allocation.minuteDebut),
        heureFin: heureDepuisMinutes(allocation.minuteDebut + allocation.minutesNormales),
        heures: Number(heuresNormales.toFixed(4)),
        periode: allocation.periode,
        categorie: allocation.categorie,
        origine: allocation.origine,
        heuresNormales: Number(heuresNormales.toFixed(4)),
        heuresSupplementaires: 0,
        explication: explicationPourSegment(allocation.origine, false, heuresFerieAutomatiques),
      });
      offsetMinutes += allocation.minutesNormales;
    }

    let minutesHSRestantes = allocation.minutesSupplementaires;
    while (minutesHSRestantes > 0) {
      let tranche: 1 | 2 | undefined;
      let minutesHS = minutesHSRestantes;
      if (allocation.categorie === "jourOuvre") {
        const limiteTranche1 = Math.max(0, Math.round(regles.seuilHeuresTranche1JourOuvre * 60) - heuresJourOuvreSupDejaAttribueesMinutes);
        minutesHS = Math.min(minutesHSRestantes, limiteTranche1);
        if (minutesHS > 0) tranche = 1;
        else { minutesHS = minutesHSRestantes; tranche = 2; }
      }

      const heuresHS = minutesHS / 60;
      const taux = tauxPourCategorie(allocation.categorie, tranche, regles);
      const repartitionJour = repartitionSupParJour.get(allocation.datePlanning) ?? repartitionVide();
      ajouterRepartition(repartitionJour, allocation.categorie, heuresHS);
      repartitionSupParJour.set(allocation.datePlanning, repartitionJour);
      ajouterRepartition(repartitionSupTotale, allocation.categorie, heuresHS);

      const tranches = tranchesParJour.get(allocation.datePlanning) ?? { tranche1: 0, tranche2: 0 };
      if (tranche === 1) tranches.tranche1 += heuresHS;
      if (tranche === 2) tranches.tranche2 += heuresHS;
      tranchesParJour.set(allocation.datePlanning, tranches);

      ajouterSegmentAudit(allocation.datePlanning, {
        datePlanning: allocation.datePlanning,
        dateReelle: allocation.dateReelle,
        heureDebut: heureDepuisMinutes(allocation.minuteDebut + offsetMinutes),
        heureFin: heureDepuisMinutes(allocation.minuteDebut + offsetMinutes + minutesHS),
        heures: Number(heuresHS.toFixed(4)),
        periode: allocation.periode,
        categorie: allocation.categorie,
        origine: allocation.origine,
        heuresNormales: 0,
        heuresSupplementaires: Number(heuresHS.toFixed(4)),
        taux,
        tranche,
        explication: `${explicationPourSegment(allocation.origine, true, heuresFerieAutomatiques)} Taux appliqué : ${taux}%.`,
      });

      if (allocation.categorie === "jourOuvre") heuresJourOuvreSupDejaAttribueesMinutes += minutesHS;
      offsetMinutes += minutesHS;
      minutesHSRestantes -= minutesHS;
    }
  }

  const cumulParJour: ResultatSemaine["cumulParJour"] = JOURS_SEMAINE.map((key) => {
    const jour = planning[key];
    const allocationsDuJour = allocations.filter((segment) => segment.datePlanning === jour.date);
    // Les allocations sont déjà triées sur le temps absolu de la semaine.
    // On conserve cet ordre : un poste de 22h à 08h doit rester affiché 22h,
    // puis 00h-08h, même si les deux portions ont la même ligne de planning.
    const audit = segmentsReelsParJour.get(jour.date) ?? [];
    const repartition = repartitionSupParJour.get(jour.date) ?? repartitionVide();
    const tranches = tranchesParJour.get(jour.date) ?? { tranche1: 0, tranche2: 0 };
    const dernierSegment = allocationsDuJour[allocationsDuJour.length - 1];
    const heuresNormales = audit.reduce((total, segment) => total + segment.heuresNormales, 0);
    const heuresSupplementaires = audit.reduce((total, segment) => total + segment.heuresSupplementaires, 0);
    const heuresJour = audit.reduce((total, segment) => total + segment.heures, 0);
    return {
      date: jour.date,
      creneaux: creneauxEffectifsParJour.get(jour.date) ?? [],
      heuresJour: Number(heuresJour.toFixed(4)),
      heuresNormales: Number(heuresNormales.toFixed(4)),
      heuresSupplementaires: Number(heuresSupplementaires.toFixed(4)),
      heuresCumulees: Number(((dernierSegment?.cumulApresMinutes ?? 0) / 60).toFixed(4)),
      depassementSeuil: Number(heuresSupplementaires.toFixed(4)),
      repartitionHeuresSupplementaires: {
        jourOuvre: Number(repartition.jourOuvre.toFixed(4)),
        nuitOuvre: Number(repartition.nuitOuvre.toFixed(4)),
        jourFerie: Number(repartition.jourFerie.toFixed(4)),
        nuitFerie: Number(repartition.nuitFerie.toFixed(4)),
      },
      heuresSupJourOuvreTranche1: Number(tranches.tranche1.toFixed(4)),
      heuresSupJourOuvreTranche2: Number(tranches.tranche2.toFixed(4)),
      segmentsReels: audit,
    };
  });

  const totalJourOuvreSup = Number(repartitionSupTotale.jourOuvre.toFixed(4));
  const totalNuitOuvreSup = Number(repartitionSupTotale.nuitOuvre.toFixed(4));
  const totalJourFerieSup = Number(repartitionSupTotale.jourFerie.toFixed(4));
  const totalNuitFerieSup = Number(repartitionSupTotale.nuitFerie.toFixed(4));
  const heuresSupplementairesTotales = Number((totalJourOuvreSup + totalNuitOuvreSup + totalJourFerieSup + totalNuitFerieSup).toFixed(4));

  const detailsParTaux: DetailHeuresSupParTaux[] = [];
  if (totalJourOuvreSup > 0) {
    const tranche1 = Math.min(regles.seuilHeuresTranche1JourOuvre, totalJourOuvreSup);
    const tranche2 = Math.max(0, totalJourOuvreSup - regles.seuilHeuresTranche1JourOuvre);
    if (tranche1 > 0) detailsParTaux.push({ taux: regles.tauxJourOuvreTranche1, libelle: `HS Jour ouvré (${regles.tauxJourOuvreTranche1}%)`, categorie: "jourOuvre", nombreHeures: Number(tranche1.toFixed(4)) });
    if (tranche2 > 0) detailsParTaux.push({ taux: regles.tauxJourOuvreTranche2, libelle: `HS Jour ouvré au-delà de ${regles.seuilHeuresTranche1JourOuvre}h (${regles.tauxJourOuvreTranche2}%)`, categorie: "jourOuvre", nombreHeures: Number(tranche2.toFixed(4)) });
  }
  if (totalNuitOuvreSup > 0) detailsParTaux.push({ taux: regles.tauxNuitOuvre, libelle: `HS Nuit ouvrée (${regles.tauxNuitOuvre}%)`, categorie: "nuitOuvre", nombreHeures: totalNuitOuvreSup });
  if (totalJourFerieSup > 0) detailsParTaux.push({ taux: regles.tauxJourFerie, libelle: `HS Jour dimanche/férié (${regles.tauxJourFerie}%)`, categorie: "jourFerie", nombreHeures: totalJourFerieSup });
  if (totalNuitFerieSup > 0) detailsParTaux.push({ taux: regles.tauxNuitFerie, libelle: `HS Nuit dimanche/férié (${regles.tauxNuitFerie}%)`, categorie: "nuitFerie", nombreHeures: totalNuitFerieSup });

  return {
    agentId: agent.id,
    heuresRealiseesTotales,
    seuilReglementaire,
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
    detailsParTaux,
    cumulParJour,
  };
}
