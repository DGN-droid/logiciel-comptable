"use client";

import { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { useDonnees } from "@/contexts/DonneesContext";
import { calculerHeuresSupSemaine } from "@/lib/calcul-hs/calcul-semaine";
import { AgentComplet, semaineMock } from "@/lib/donnees-mock";
import type { AgentData } from "@/lib/donnees-factices";
import { ResultatSemaine } from "@/lib/calcul-hs/types";
import { SemainePlanning } from "@/lib/calcul-hs/types";
import { libelleCategorieHeure, libelleOrigineHeure } from "@/lib/calcul-hs/segments";
import { ExcelCell, telechargerExcel, telechargerBilanExcel, telechargerBilanExcelMensuel } from "@/lib/export-excel";
import { enregistrerExportHistorique } from "@/lib/historique-exports";
import { memoriserEntreprisePourFichier } from "@/lib/fichiers-generes";
import { cleSuiviJour, suiviJourParDefaut } from "@/lib/suivi-heures";
import KpiCard from "@/components/KpiCard";
import PanneauDetail from "@/components/PanneauDetail";
import ModalDetailHeuresAgent from "@/components/ModalDetailHeuresAgent";
import { ArrowRight, Download, CheckCircle2, ChevronDown, Eye, FileSpreadsheet } from "lucide-react";

interface AgentDashboardRow {
  agent: AgentComplet;
  resultat: ResultatSemaine;
  planning: SemainePlanning;
  joursHeures: {
    lun: number;
    mar: number;
    mer: number;
    jeu: number;
    ven: number;
    sam: number;
    dim: number;
  };
  suivi: {
    validees: number;
    aControler: number;
    absentes: number;
  };
}

const joursSemaine: Array<keyof AgentDashboardRow["joursHeures"]> = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];

function dateLocale(dateString: string) {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function dateLocaleAujourdHuiISO() {
  const maintenant = new Date();
  return [
    String(maintenant.getFullYear()).padStart(4, "0"),
    String(maintenant.getMonth() + 1).padStart(2, "0"),
    String(maintenant.getDate()).padStart(2, "0"),
  ].join("-");
}

function dateHeureLocale() {
  const maintenant = new Date();
  const date = dateLocaleAujourdHuiISO();
  const heure = `${String(maintenant.getHours()).padStart(2, "0")}:${String(maintenant.getMinutes()).padStart(2, "0")}`;
  return `${date} ${heure}`;
}

function semaineLocaleDepuisDate(dateString: string) {
  const reference = dateLocale(dateString);
  if (Number.isNaN(reference.getTime())) {
    return { libelle: semaineMock.libelle, dateDebut: semaineMock.dateDebut, dateFin: semaineMock.dateFin };
  }
  const jour = reference.getDay() || 7;
  const debut = new Date(reference);
  debut.setDate(reference.getDate() - jour + 1);
  const fin = new Date(debut);
  fin.setDate(debut.getDate() + 6);
  const semaineReference = dateLocale(semaineMock.dateDebut);
  const numero = 30 + Math.round((debut.getTime() - semaineReference.getTime()) / (7 * 86400000));
  const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return { libelle: `S${numero}`, dateDebut: iso(debut), dateFin: iso(fin) };
}

function libelleControle(realise: number, normales: number, heuresSup: number) {
  const ecart = Number((realise - normales - heuresSup).toFixed(2));
  return Math.abs(ecart) < 0.01 ? "OK" : `Écart ${ecart.toString().replace(".", ",")} h`;
}

function ventilerDetailReel(detail: ResultatSemaine["cumulParJour"][number]) {
  return (detail.segmentsReels ?? []).reduce(
    (total, segment) => {
      if (segment.periode === "jour") {
        total.realiseJour += segment.heures;
        total.normalJour += segment.heuresNormales;
        total.hsJour += segment.heuresSupplementaires;
      } else {
        total.realiseNuit += segment.heures;
        total.normalNuit += segment.heuresNormales;
        total.hsNuit += segment.heuresSupplementaires;
      }
      return total;
    },
    { realiseJour: 0, realiseNuit: 0, normalJour: 0, normalNuit: 0, hsJour: 0, hsNuit: 0 },
  );
}

type BilanExcelData = {
  feuilleSemaine: ExcelCell[][];
  feuilleCumul: ExcelCell[][];
  feuilleAudit: ExcelCell[][];
  feuilleMensuelle: ExcelCell[][];
  feuilleBilanHebdomadaire: ExcelCell[][];
};

type ArchiveCloture = {
  libelleSemaine: string;
  dateArchivage: string;
  bilan: BilanExcelData;
};

type BilanHebdomadaireArchive = {
  libelleSemaine: string;
  dateArchivage: string;
  lignes: ExcelCell[][];
};

const CLE_ARCHIVE_CLOTURE = "fipa_bilan_semaine_cloturee";
const CLE_ARCHIVES_HEBDOMADAIRES = "fipa_bilans_hebdomadaires";
type NombreSemainesMensuelles = 2 | 3 | 4;

function lireArchivesHebdomadaires() {
  try {
    const contenu = window.localStorage.getItem(CLE_ARCHIVES_HEBDOMADAIRES);
    if (!contenu) return [] as BilanHebdomadaireArchive[];
    const archives = JSON.parse(contenu) as BilanHebdomadaireArchive[];
    return Array.isArray(archives) ? archives.filter((archive) => archive?.libelleSemaine && Array.isArray(archive.lignes)) : [];
  } catch {
    return [] as BilanHebdomadaireArchive[];
  }
}

function construireBilanMensuelDepuisSemaines(semaines: BilanHebdomadaireArchive[]) {
  const lignes: ExcelCell[][] = [];

  semaines.forEach((semaine, index) => {
    if (index > 0) lignes.push([]);
    lignes.push(...semaine.lignes);
  });

  return lignes;
}

interface DashboardFilterProps {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}

function DashboardFilter({ label, value, options, onChange }: DashboardFilterProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        className="flex items-center gap-2 bg-gray-50 px-3 py-2 rounded-[18px] border border-gray-200 text-gray-700 transition-all duration-200 hover:-translate-y-0.5 hover:bg-white hover:border-[#264387]/40 hover:shadow-md"
        aria-expanded={isOpen}
      >
        <span className="text-xs text-gray-500 font-medium">{label} :</span>
        <span className="font-semibold text-gray-900 capitalize">{value}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>
      {isOpen && (
        <div className="absolute left-0 top-full mt-2 z-20 min-w-full w-max max-w-[260px] rounded-[18px] border border-gray-200 bg-white p-1.5 shadow-lg">
          {options.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                onChange(option);
                setIsOpen(false);
              }}
              className={`block w-full rounded-[12px] px-3 py-2 text-left text-sm transition-colors hover:bg-blue-50 ${option === value ? "bg-blue-50 font-semibold text-[#264387]" : "text-gray-700"}`}
            >
              {option}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Home() {
  const {
    agentsEntreprise,
    entreprises,
    entrepriseSelectionnee,
    plannings,
    joursFeries,
    joursFeriesGouvernement,
    suivisJours,
    regles,
    dateReference,
    setDateReference,
    reinitialiserSemaine,
    notifier,
    setEntrepriseSelectionneeId,
  } = useDonnees();
  const peutGererEntreprise = entrepriseSelectionnee?.peutGerer !== false;
  const selectedEntreprise = entrepriseSelectionnee?.nom ?? "";
  const entreprisesDisponibles = entreprises.map((entreprise) => entreprise.nom);
  const setSelectedEntreprise = (nom: string) => {
    const entreprise = entreprises.find((item) => item.nom === nom);
    if (entreprise) setEntrepriseSelectionneeId(entreprise.id);
  };
  const [selectedService, setSelectedService] = useState("Tous");
  const [selectedRegime, setSelectedRegime] = useState("Tous");
  const [selectedAgentId, setSelectedAgentId] = useState<string>("");
  const [detailModalAgentId, setDetailModalAgentId] = useState<string | null>(null);
  const [nombreSemainesMensuelles, setNombreSemainesMensuelles] = useState<NombreSemainesMensuelles>(4);
  const [clotureEnAttente, setClotureEnAttente] = useState(false);
  const [semaineCloturee, setSemaineCloturee] = useState(false);
  const [panneauBilanOuvert, setPanneauBilanOuvert] = useState(false);
  const [bilanSemaine, setBilanSemaine] = useState<string[][] | null>(null);
  const [bilanExcel, setBilanExcel] = useState<BilanExcelData | null>(null);
  const [archiveCloture, setArchiveCloture] = useState<ArchiveCloture | null>(null);
  const [horodatageCalcul, setHorodatageCalcul] = useState("—");
  const semaineActive = useMemo(() => semaineLocaleDepuisDate(dateReference), [dateReference]);
  const planningEstDisponible = dateReference >= semaineActive.dateDebut && dateReference <= semaineActive.dateFin;

  useEffect(() => {
    setHorodatageCalcul(dateHeureLocale());
  }, []);

  useEffect(() => {
    setSemaineCloturee(false);
    setClotureEnAttente(false);
    setBilanExcel(null);
    setArchiveCloture(null);
    setPanneauBilanOuvert(false);
    const timer = window.setTimeout(() => {
      try {
        const archive = window.localStorage.getItem(CLE_ARCHIVE_CLOTURE);
        if (!archive) return;
        const archiveParsee = JSON.parse(archive) as ArchiveCloture;
        if (archiveParsee.libelleSemaine !== semaineActive.libelle || !archiveParsee.bilan) return;
        const bilanArchive = {
          ...archiveParsee.bilan,
          feuilleMensuelle: archiveParsee.bilan.feuilleMensuelle ?? archiveParsee.bilan.feuilleBilanHebdomadaire ?? [],
          feuilleBilanHebdomadaire: archiveParsee.bilan.feuilleBilanHebdomadaire ?? archiveParsee.bilan.feuilleMensuelle ?? [],
        };
        const archiveNormalisee = { ...archiveParsee, bilan: bilanArchive };
        setArchiveCloture(archiveNormalisee);
        setBilanExcel(bilanArchive);
        setSemaineCloturee(true);
      } catch {
        window.localStorage.removeItem(CLE_ARCHIVE_CLOTURE);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [semaineActive.libelle]);

  // Calculer les résultats pour tous les agents actifs (ou tous)
  const agentsActifs = useMemo(() => agentsEntreprise.filter((a) => a.statut === "Actif"), [agentsEntreprise]);

  const agentRows: AgentDashboardRow[] = useMemo(() => {
    return agentsActifs.map((agent) => {
      const planning = planningEstDisponible ? plannings[agent.id] || {
        lun: { date: "", creneaux: [] },
        mar: { date: "", creneaux: [] },
        mer: { date: "", creneaux: [] },
        jeu: { date: "", creneaux: [] },
        ven: { date: "", creneaux: [] },
        sam: { date: "", creneaux: [] },
        dim: { date: "", creneaux: [] },
      } : {
        lun: { date: "", creneaux: [] },
        mar: { date: "", creneaux: [] },
        mer: { date: "", creneaux: [] },
        jeu: { date: "", creneaux: [] },
        ven: { date: "", creneaux: [] },
        sam: { date: "", creneaux: [] },
        dim: { date: "", creneaux: [] },
      };

      const resultat = calculerHeuresSupSemaine(agent, planning, joursFeries, regles, joursFeriesGouvernement);

      return {
        agent,
        resultat,
        planning,
        joursHeures: {
          lun: resultat.cumulParJour[0]?.heuresJour ?? 0,
          mar: resultat.cumulParJour[1]?.heuresJour ?? 0,
          mer: resultat.cumulParJour[2]?.heuresJour ?? 0,
          jeu: resultat.cumulParJour[3]?.heuresJour ?? 0,
          ven: resultat.cumulParJour[4]?.heuresJour ?? 0,
          sam: resultat.cumulParJour[5]?.heuresJour ?? 0,
          dim: resultat.cumulParJour[6]?.heuresJour ?? 0,
        },
        suivi: joursSemaine.reduce(
          (compteur, jour) => {
            const date = planning[jour].date;
            const suivi = date
              ? suivisJours[cleSuiviJour(agent.id, date)] ?? suiviJourParDefaut(agent.id, date)
              : suiviJourParDefaut(agent.id, "");
            if (suivi.statut === "valide") compteur.validees += 1;
            if (suivi.statut === "a_renseigner") compteur.aControler += 1;
            if (suivi.statut === "absent") compteur.absentes += 1;
            return compteur;
          },
          { validees: 0, aControler: 0, absentes: 0 },
        ),
      };
    });
  }, [agentsActifs, plannings, joursFeries, joursFeriesGouvernement, suivisJours, planningEstDisponible, regles]);

  const servicesDisponibles = useMemo(
    () => ["Tous", ...Array.from(new Set(agentsActifs.map((agent) => agent.poste))).sort()],
    [agentsActifs]
  );
  const regimesDisponibles = useMemo(
    () => ["Tous", ...Array.from(new Set(agentsActifs.map((agent) => agent.libelleRegime))).sort()],
    [agentsActifs]
  );

  const agentRowsFiltres = useMemo(
    () => agentRows.filter(
      ({ agent }) =>
        (selectedService === "Tous" || agent.poste === selectedService) &&
        (selectedRegime === "Tous" || agent.libelleRegime === selectedRegime)
    ),
    [agentRows, selectedService, selectedRegime]
  );

  const libelleSemaine = semaineActive.libelle;
  const libelleDateReference = dateLocale(dateReference).toLocaleDateString("fr-FR", { dateStyle: "full" });

  // Sélectionner le premier agent si l'actuel n'existe plus
  const activeSelectedId = useMemo(() => {
    if (agentRowsFiltres.some((r) => r.agent.id === selectedAgentId)) {
      return selectedAgentId;
    }
    return agentRowsFiltres[0]?.agent.id || "";
  }, [agentRowsFiltres, selectedAgentId]);

  const currentRow = agentRowsFiltres.find((r) => r.agent.id === activeSelectedId) || agentRowsFiltres[0];

  // Calculs KPI globaux
  const totalHsSemaine = useMemo(() => {
    const sum = agentRowsFiltres.reduce((acc, row) => acc + row.resultat.heuresSupplementairesTotales, 0);
    return Number(sum.toFixed(1));
  }, [agentRowsFiltres]);

  const agentsEnHsCount = useMemo(() => {
    return agentRowsFiltres.filter((row) => row.resultat.heuresSupplementairesTotales > 0).length;
  }, [agentRowsFiltres]);

  const seuilsLabel = useMemo(() => {
    const comptes = new Map<number, number>();
    for (const { agent } of agentRowsFiltres) {
      comptes.set(agent.dureeReferenceSemaine, (comptes.get(agent.dureeReferenceSemaine) || 0) + 1);
    }
    return Array.from(comptes.entries())
      .sort(([seuilA], [seuilB]) => seuilB - seuilA)
      .map(([seuil, nombre]) => `${nombre} ${nombre > 1 ? "agents" : "agent"} à ${seuil} h`)
      .join(" · ") || "Aucun agent";
  }, [agentRowsFiltres]);

  const ventilationParTaux = useMemo(() => {
    const heuresParTaux = new Map<number, number>();
    for (const { resultat } of agentRowsFiltres) {
      for (const detail of resultat.detailsParTaux) {
        heuresParTaux.set(detail.taux, (heuresParTaux.get(detail.taux) || 0) + detail.nombreHeures);
      }
    }
    const tauxConfigures = Array.from(
      new Set([
        regles.tauxJourOuvreTranche1,
        regles.tauxJourOuvreTranche2,
        regles.tauxNuitOuvre,
        regles.tauxJourFerie,
        regles.tauxNuitFerie,
      ])
    );
    const couleurs = ["#264387", "#1c6943", "#f59e0b", "#dc2626", "#7c3aed"];
    return tauxConfigures.map((taux, index) => ({
      label: `${taux}%`,
      value: totalHsSemaine > 0 ? ((heuresParTaux.get(taux) || 0) / totalHsSemaine) * 100 : 0,
      color: couleurs[index % couleurs.length],
    }));
  }, [agentRowsFiltres, totalHsSemaine, regles]);

  const exporterDashboard = () => {
    const fileName = `${libelleSemaine}-decompte.xlsx`;
    memoriserEntreprisePourFichier(fileName, entrepriseSelectionnee?.id);
    const lignes = [
      ["Agent", "Poste", "Référence hebdomadaire", "Heures réalisées", "Heures supplémentaires"],
      ...agentRowsFiltres.map(({ agent, resultat }) => [
        agent.nomComplet,
        agent.poste,
        `${agent.dureeReferenceSemaine} h`,
        `${resultat.heuresRealiseesTotales} h`,
        `${resultat.heuresSupplementairesTotales} h`,
      ]),
    ];
    let fichier: Blob | undefined;
    const fileSizeBytes = telechargerExcel(fileName, lignes, "Décompte", (blob) => { fichier = blob; });
    void enregistrerExportHistorique({ fileName, exportType: "decompte", periodLabel: libelleSemaine, fileSizeBytes, apercu: [{ nom: "Décompte", lignes }] });
  };

  const construireBilanSemaine = (): string[][] => [
    [
      "Agent",
      "Matricule",
      "Poste",
      "Jour",
      "Date",
      "Créneaux saisis",
      "Heures réalisées",
      "Heures normales",
      "HS jour ouvré - tranche 1",
      "HS jour ouvré - tranche 2",
      "HS nuit ouvré",
      "HS jour férié",
      "HS nuit férié",
      "Cumul semaine",
      "Seuil réglementaire",
      "Statut de suivi",
      "Note",
    ],
    ...agentRows.flatMap(({ agent, resultat, planning }) =>
      joursSemaine.map((jour, index) => {
        const jourPlanning = planning[jour];
        const detail = resultat.cumulParJour[index];
        const suivi = jourPlanning.date
          ? suivisJours[cleSuiviJour(agent.id, jourPlanning.date)] ?? suiviJourParDefaut(agent.id, jourPlanning.date)
          : suiviJourParDefaut(agent.id, "");
        const creneaux = jourPlanning.creneaux.map((creneau) => `${creneau.heureDebut}-${creneau.heureFin}`).join(" | ");

        return [
          agent.nomComplet,
          agent.matricule,
          agent.poste,
          jour.toUpperCase(),
          jourPlanning.date,
          creneaux || "Aucun créneau",
          `${detail?.heuresJour ?? 0} h`,
          `${detail?.heuresNormales ?? 0} h`,
          `${detail?.heuresSupJourOuvreTranche1 ?? 0} h`,
          `${detail?.heuresSupJourOuvreTranche2 ?? 0} h`,
          `${detail?.repartitionHeuresSupplementaires.nuitOuvre ?? 0} h`,
          `${detail?.repartitionHeuresSupplementaires.jourFerie ?? 0} h`,
          `${detail?.repartitionHeuresSupplementaires.nuitFerie ?? 0} h`,
          `${detail?.heuresCumulees ?? 0} h`,
          `${resultat.seuilReglementaire} h`,
          suivi.statut,
          suivi.note,
        ];
      }),
    ),
  ];

  const construireBilanExcel = (): { feuilleSemaine: ExcelCell[][]; feuilleCumul: ExcelCell[][]; feuilleAudit: ExcelCell[][] } => {
    const arrondir = (valeur: number) => Number(valeur.toFixed(2));
    const taux = {
      jourOuvreTranche1: regles.tauxJourOuvreTranche1,
      jourOuvreTranche2: regles.tauxJourOuvreTranche2,
      nuitOuvre: regles.tauxNuitOuvre,
      jourFerie: regles.tauxJourFerie,
      nuitFerie: regles.tauxNuitFerie,
    };

    const libelleDateExcel = (date: string, fallback: string) => {
      if (!date) return fallback.toUpperCase();
      return dateLocale(date).toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    };

    const entetesSemaine: ExcelCell[] = [
      "Horaire",
      ...joursSemaine.map((jour) => libelleDateExcel(agentRows[0]?.planning[jour].date ?? "", jour)),
      "TOTAL HEURES REELLES",
      "Nombre d'heures réglementaires",
      "Total HS",
      `HS jour à ${taux.jourOuvreTranche1}% (semaine)`,
      `HS jour à ${taux.jourOuvreTranche2}% (semaine)`,
      `HS nuit à ${taux.nuitOuvre}%`,
      `HS jour à ${taux.jourFerie}% (D & JF)`,
      `HS nuit à ${taux.nuitFerie}% (D & JF)`,
      "",
      "Contrôle",
    ];

    const entetesCumul: ExcelCell[] = [
      "Horaire",
      `HS jour à ${taux.jourOuvreTranche1}% (semaine)`,
      `HS jour à ${taux.jourOuvreTranche2}% (semaine)`,
      `HS nuit à ${taux.nuitOuvre}%`,
      `HS jour à ${taux.jourFerie}% (D & JF)`,
      `HS nuit à ${taux.nuitFerie}% (D & JF)`,
      "CUMUL",
      "Contrôle",
    ];

    const lignesSemaine: ExcelCell[][] = [entetesSemaine];
    const lignesCumul: ExcelCell[][] = [entetesCumul];
    const lignesAudit: ExcelCell[][] = [[
      "Agent",
      "Jour de début du créneau",
      "Date réelle",
      "Plage horaire",
      "Heures HS",
      "Catégorie",
      "Origine",
      "Taux appliqué",
      "Explication",
    ]];
    const tauxFinanciers = Array.from(new Set(Object.values(taux)));
    const cumulFinancierParAgent: Array<{
      nom: string;
      heuresParTaux: Map<number, number>;
      total: number;
    }> = [];

    agentRows.forEach(({ agent, resultat }) => {
      resultat.cumulParJour.forEach((detail) => {
        (detail.segmentsReels ?? [])
          .filter((segment) => segment.heuresSupplementaires > 0)
          .forEach((segment) => {
            lignesAudit.push([
              agent.nomComplet,
              detail.date,
              segment.dateReelle,
              `${segment.heureDebut} → ${segment.heureFin}`,
              arrondir(segment.heuresSupplementaires),
              libelleCategorieHeure(segment.categorie),
              libelleOrigineHeure(segment.origine),
              segment.taux ?? "",
              segment.explication ?? "",
            ]);
          });
      });

      const ventilations = resultat.cumulParJour.map((detail) => {
        const realise = ventilerDetailReel(detail);
        return {
          realiseJour: arrondir(realise.realiseJour),
          realiseNuit: arrondir(realise.realiseNuit),
          normalJour: arrondir(realise.normalJour),
          normalNuit: arrondir(realise.normalNuit),
          hsJour: arrondir(realise.hsJour),
          hsNuit: arrondir(realise.hsNuit),
        };
      });

      const totalJour = arrondir(ventilations.reduce((total, ventilation) => total + ventilation.realiseJour, 0));
      const totalNuit = arrondir(ventilations.reduce((total, ventilation) => total + ventilation.realiseNuit, 0));
      const normalJour = arrondir(ventilations.reduce((total, ventilation) => total + ventilation.normalJour, 0));
      const normalNuit = arrondir(ventilations.reduce((total, ventilation) => total + ventilation.normalNuit, 0));
      const hsJourOuvreTranche1 = arrondir(resultat.cumulParJour.reduce((total, detail) => total + detail.heuresSupJourOuvreTranche1, 0));
      const hsJourOuvreTranche2 = arrondir(resultat.cumulParJour.reduce((total, detail) => total + detail.heuresSupJourOuvreTranche2, 0));
      const hsJourFerie = arrondir(resultat.repartitionHeuresSupplementaires.jourFerie);
      const hsNuitOuvre = arrondir(resultat.repartitionHeuresSupplementaires.nuitOuvre);
      const hsNuitFerie = arrondir(resultat.repartitionHeuresSupplementaires.nuitFerie);
      const totalHsJour = arrondir(hsJourOuvreTranche1 + hsJourOuvreTranche2 + hsJourFerie);
      const totalHsNuit = arrondir(hsNuitOuvre + hsNuitFerie);

      lignesSemaine.push(
        [
          agent.nomComplet,
          ...ventilations.map((ventilation) => ventilation.realiseJour),
          totalJour,
          normalJour,
          totalHsJour,
          hsJourOuvreTranche1,
          hsJourOuvreTranche2,
          0,
          hsJourFerie,
          0,
          "",
          libelleControle(totalJour, normalJour, totalHsJour),
        ],
        [
          `${agent.nomComplet} (Nuit)`,
          ...ventilations.map((ventilation) => ventilation.realiseNuit),
          totalNuit,
          normalNuit,
          totalHsNuit,
          0,
          0,
          hsNuitOuvre,
          0,
          hsNuitFerie,
          "",
          libelleControle(totalNuit, normalNuit, totalHsNuit),
        ],
      );

      lignesCumul.push(
        [agent.nomComplet, hsJourOuvreTranche1, hsJourOuvreTranche2, 0, hsJourFerie, 0, totalHsJour, libelleControle(totalHsJour, hsJourOuvreTranche1 + hsJourOuvreTranche2 + hsJourFerie, 0)],
        [`${agent.nomComplet} (Nuit)`, 0, 0, hsNuitOuvre, 0, hsNuitFerie, totalHsNuit, libelleControle(totalHsNuit, hsNuitOuvre + hsNuitFerie, 0)],
      );

      // Cette synthèse regroupe uniquement les heures portant le même taux.
      // Le détail par catégorie reste conservé dans les lignes précédentes.
      const heuresParTaux = new Map<number, number>();
      resultat.detailsParTaux.forEach((detail) => {
        heuresParTaux.set(detail.taux, (heuresParTaux.get(detail.taux) ?? 0) + detail.nombreHeures);
      });
      cumulFinancierParAgent.push({
        nom: agent.nomComplet,
        heuresParTaux,
        total: resultat.heuresSupplementairesTotales,
      });
    });

    lignesCumul.push([]);
    lignesCumul.push([
      "CUMUL FINANCIER PAR TAUX",
      ...tauxFinanciers.map(() => ""),
      "",
    ]);
    lignesCumul.push([
      "Agent",
      ...tauxFinanciers.map((tauxCourant) => `${tauxCourant}%`),
      "Total HS",
    ]);

    const totalParTaux = new Map<number, number>();
    let totalGeneral = 0;
    cumulFinancierParAgent.forEach(({ nom, heuresParTaux, total }) => {
      const ligne: ExcelCell[] = [nom];
      tauxFinanciers.forEach((tauxCourant) => {
        const heures = Number((heuresParTaux.get(tauxCourant) ?? 0).toFixed(2));
        ligne.push(heures);
        totalParTaux.set(tauxCourant, (totalParTaux.get(tauxCourant) ?? 0) + heures);
      });
      ligne.push(Number(total.toFixed(2)));
      totalGeneral += total;
      lignesCumul.push(ligne);
    });

    lignesCumul.push([
      "TOTAL GÉNÉRAL",
      ...tauxFinanciers.map((tauxCourant) => Number((totalParTaux.get(tauxCourant) ?? 0).toFixed(2))),
      Number(totalGeneral.toFixed(2)),
    ]);
    lignesCumul.push([]);
    lignesCumul.push([
      "POINT DE VIGILANCE",
      "Les heures ayant le même taux sont cumulées ici pour la synthèse financière. Le détail par catégorie reste conservé séparément afin de distinguer leur origine (par exemple : nuit ouvrée à 50 % et jour dimanche/férié à 50 %).",
    ]);

    return { feuilleSemaine: lignesSemaine, feuilleCumul: lignesCumul, feuilleAudit: lignesAudit };
  };

  const construireBilanHebdomadaireExcel = (): ExcelCell[][] => {
    const arrondir = (valeur: number) => Number(valeur.toFixed(2));
    const taux = {
      jourOuvreTranche1: regles.tauxJourOuvreTranche1,
      jourOuvreTranche2: regles.tauxJourOuvreTranche2,
      nuitOuvre: regles.tauxNuitOuvre,
      jourFerie: regles.tauxJourFerie,
      nuitFerie: regles.tauxNuitFerie,
    };

    const libelleDateMensuel = (date: string, fallback: string) => {
      if (!date) return fallback.toUpperCase();
      const libelle = dateLocale(date).toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).replace(/\./g, "");
      return libelle.charAt(0).toUpperCase() + libelle.slice(1);
    };

    const entetesSemaine: ExcelCell[] = [
      "Horaire",
      ...joursSemaine.map((jour) => libelleDateMensuel(agentRows[0]?.planning[jour].date ?? "", jour)),
      "TOTAL HEURES REELLES",
      "Nombre d'heures réglementaires",
      "Total HS",
      `HS jour à ${taux.jourOuvreTranche1}% (semaine)`,
      `HS jour à ${taux.jourOuvreTranche2}% (semaine)`,
      `HS nuit à ${taux.nuitOuvre}%`,
      `HS jour à ${taux.jourFerie}% (D & JF)`,
      `HS nuit à ${taux.nuitFerie}% (D & JF)`,
      "",
      "Contrôle",
    ];
    const lignesSemaine: ExcelCell[][] = [entetesSemaine];
    const lignesCumul: ExcelCell[][] = [[
      "Horaire",
      `HS jour à ${taux.jourOuvreTranche1}% (semaine)`,
      `HS jour à ${taux.jourOuvreTranche2}% (semaine)`,
      `HS nuit à ${taux.nuitOuvre}%`,
      `HS jour à ${taux.jourFerie}% (D & JF)`,
      `HS nuit à ${taux.nuitFerie}% (D & JF)`,
      "",
      "CUMUL",
      "Contrôle",
    ]];
    const totauxParJour = joursSemaine.map(() => 0);
    let totalHeuresReelles = 0;
    let totalHeuresReglementaires = 0;
    let totalHeuresSup = 0;
    let totalGeneral = 0;

    agentRows.forEach(({ agent, resultat }) => {
      const ventilations = resultat.cumulParJour.map((detail) => {
        const realise = ventilerDetailReel(detail);
        const hsJourOuvre = detail.heuresSupJourOuvreTranche1 + detail.heuresSupJourOuvreTranche2;
        const hsJour = hsJourOuvre + detail.repartitionHeuresSupplementaires.jourFerie;
        const hsNuit = detail.repartitionHeuresSupplementaires.nuitOuvre + detail.repartitionHeuresSupplementaires.nuitFerie;
        return {
          realiseJour: arrondir(realise.realiseJour),
          realiseNuit: arrondir(realise.realiseNuit),
          normalJour: arrondir(realise.normalJour),
          normalNuit: arrondir(realise.normalNuit),
          hsJourOuvreTranche1: arrondir(detail.heuresSupJourOuvreTranche1),
          hsJourOuvreTranche2: arrondir(detail.heuresSupJourOuvreTranche2),
          hsNuitOuvre: arrondir(detail.repartitionHeuresSupplementaires.nuitOuvre),
          hsJourFerie: arrondir(detail.repartitionHeuresSupplementaires.jourFerie),
          hsNuitFerie: arrondir(detail.repartitionHeuresSupplementaires.nuitFerie),
          hsJour: arrondir(hsJour),
          hsNuit: arrondir(hsNuit),
        };
      });

      const totalJour = arrondir(ventilations.reduce((total, ventilation) => total + ventilation.realiseJour, 0));
      const totalNuit = arrondir(ventilations.reduce((total, ventilation) => total + ventilation.realiseNuit, 0));
      const normalJour = arrondir(ventilations.reduce((total, ventilation) => total + ventilation.normalJour, 0));
      const normalNuit = arrondir(ventilations.reduce((total, ventilation) => total + ventilation.normalNuit, 0));
      const hsJourOuvreTranche1 = arrondir(ventilations.reduce((total, ventilation) => total + ventilation.hsJourOuvreTranche1, 0));
      const hsJourOuvreTranche2 = arrondir(ventilations.reduce((total, ventilation) => total + ventilation.hsJourOuvreTranche2, 0));
      const hsNuitOuvre = arrondir(ventilations.reduce((total, ventilation) => total + ventilation.hsNuitOuvre, 0));
      const hsJourFerie = arrondir(ventilations.reduce((total, ventilation) => total + ventilation.hsJourFerie, 0));
      const hsNuitFerie = arrondir(ventilations.reduce((total, ventilation) => total + ventilation.hsNuitFerie, 0));
      const totalHsJour = arrondir(hsJourOuvreTranche1 + hsJourOuvreTranche2 + hsJourFerie);
      const totalHsNuit = arrondir(hsNuitOuvre + hsNuitFerie);

      lignesSemaine.push(
        [agent.nomComplet, ...ventilations.map((ventilation) => ventilation.realiseJour), totalJour, normalJour, totalHsJour, hsJourOuvreTranche1, hsJourOuvreTranche2, 0, hsJourFerie, 0, "", libelleControle(totalJour, normalJour, totalHsJour)],
        [`${agent.nomComplet} (Nuit)`, ...ventilations.map((ventilation) => ventilation.realiseNuit), totalNuit, normalNuit, totalHsNuit, 0, 0, hsNuitOuvre, 0, hsNuitFerie, "", libelleControle(totalNuit, normalNuit, totalHsNuit)],
      );
      lignesCumul.push(
        [agent.nomComplet, hsJourOuvreTranche1, hsJourOuvreTranche2, 0, hsJourFerie, 0, "", totalHsJour, libelleControle(totalHsJour, hsJourOuvreTranche1 + hsJourOuvreTranche2 + hsJourFerie, 0)],
        [`${agent.nomComplet} (Nuit)`, 0, 0, hsNuitOuvre, 0, hsNuitFerie, "", totalHsNuit, libelleControle(totalHsNuit, hsNuitOuvre + hsNuitFerie, 0)],
      );

      ventilations.forEach((ventilation, index) => {
        totauxParJour[index] += ventilation.realiseJour + ventilation.realiseNuit;
      });
      totalHeuresReelles += totalJour + totalNuit;
      totalHeuresReglementaires += normalJour + normalNuit;
      totalHeuresSup += totalHsJour + totalHsNuit;
      totalGeneral += totalHsJour + totalHsNuit;
    });

    lignesSemaine.push([
      "TOTAL",
      ...totauxParJour.map(arrondir),
      arrondir(totalHeuresReelles),
      arrondir(totalHeuresReglementaires),
      arrondir(totalHeuresSup),
      "",
      "",
      "",
      "",
      "",
      "",
      libelleControle(totalHeuresReelles, totalHeuresReglementaires, totalHeuresSup),
    ]);
    lignesCumul.push(["TOTAL GENERAL", "", "", "", "", "", "", arrondir(totalGeneral), libelleControle(totalGeneral, totalGeneral, 0)]);
    lignesCumul.push([]);
    lignesCumul.push([
      "POINT DE VIGILANCE",
      "Le détail jour/nuit reste séparé. Les heures portant le même taux peuvent être additionnées pour la synthèse financière, mais leur origine reste identifiable dans les lignes jour et nuit.",
    ]);

    // Cette feuille hebdomadaire conserve uniquement la structure « Cumul HS » du modèle du cabinet.
    return lignesCumul;
  };

  const preparerCloture = () => {
    if (semaineCloturee || clotureEnAttente) return;
    const bilanDetaille = construireBilanExcel();
    const bilanHebdomadaire = construireBilanHebdomadaireExcel();
    const archivesExistantes = lireArchivesHebdomadaires().filter((archive) => archive.libelleSemaine !== libelleSemaine);
    const archivesPourPeriode = [
      ...archivesExistantes,
      { libelleSemaine, dateArchivage: dateHeureLocale(), lignes: bilanHebdomadaire },
    ].slice(-nombreSemainesMensuelles);
    setBilanExcel({
      feuilleSemaine: bilanDetaille.feuilleSemaine,
      feuilleCumul: bilanDetaille.feuilleCumul,
      feuilleAudit: bilanDetaille.feuilleAudit,
      feuilleMensuelle: construireBilanMensuelDepuisSemaines(archivesPourPeriode),
      feuilleBilanHebdomadaire: bilanHebdomadaire,
    });
    setClotureEnAttente(true);
    setPanneauBilanOuvert(true);
  };

  const genererBilanEtNettoyer = (format: "detaille" | "mensuel") => {
    if (!bilanExcel) return;
    if (format === "detaille") {
      const fileName = `LaFIPA-${libelleSemaine}-bilan-detaille.xlsx`;
      memoriserEntreprisePourFichier(fileName, entrepriseSelectionnee?.id);
      const fileSizeBytes = telechargerBilanExcel(fileName, bilanExcel.feuilleSemaine, bilanExcel.feuilleCumul, libelleSemaine, bilanExcel.feuilleAudit);
      void enregistrerExportHistorique({ fileName, exportType: "bilan-detaille", periodLabel: libelleSemaine, fileSizeBytes, apercu: [{ nom: `Décompte ${libelleSemaine}`, lignes: bilanExcel.feuilleSemaine }, { nom: `Cumul HS ${libelleSemaine}`, lignes: bilanExcel.feuilleCumul }] });
    } else {
      const fileName = `LaFIPA-${libelleSemaine}-bilan-mensuel.xlsx`;
      memoriserEntreprisePourFichier(fileName, entrepriseSelectionnee?.id);
      const fileSizeBytes = telechargerBilanExcelMensuel(fileName, bilanExcel.feuilleMensuelle, libelleSemaine);
      void enregistrerExportHistorique({ fileName, exportType: "bilan-mensuel", periodLabel: libelleSemaine, fileSizeBytes, apercu: [{ nom: `Bilan mensuel ${libelleSemaine}`, lignes: bilanExcel.feuilleMensuelle }] });
    }
    const archivesHebdomadaires = [
      ...lireArchivesHebdomadaires().filter((archive) => archive.libelleSemaine !== libelleSemaine),
      { libelleSemaine, dateArchivage: dateHeureLocale(), lignes: bilanExcel.feuilleBilanHebdomadaire },
    ];
    const archive: ArchiveCloture = {
      libelleSemaine,
      dateArchivage: dateHeureLocale(),
      bilan: bilanExcel,
    };
    try {
      window.localStorage.setItem(CLE_ARCHIVE_CLOTURE, JSON.stringify(archive));
      window.localStorage.setItem(CLE_ARCHIVES_HEBDOMADAIRES, JSON.stringify(archivesHebdomadaires));
      setArchiveCloture(archive);
    } catch {
      notifier("Le bilan a été généré, mais son archivage local n’est pas disponible.", "warning");
    }
    reinitialiserSemaine(semaineActive.dateDebut, semaineActive.dateFin);
    setClotureEnAttente(false);
    setSemaineCloturee(true);
    setPanneauBilanOuvert(false);
    notifier(`Bilan de ${libelleSemaine} généré, archivé et semaine nettoyée.`);
  };

  const restaurerArchiveCloture = () => {
    if (!archiveCloture) return;
    setBilanExcel(archiveCloture.bilan);
    setClotureEnAttente(false);
    setSemaineCloturee(true);
    setPanneauBilanOuvert(false);
    notifier(`Archive de ${archiveCloture.libelleSemaine} restaurée.`);
  };

  // Adapter le ResultatSemaine au format attendu par PanneauDetail
  const agentDetailForPanel = useMemo(() => {
    if (!currentRow) return null;
    const { agent, resultat } = currentRow;

    // Extraire les taux de detailsParTaux
    const getTauxHeures = (categorie: string, index = 0) => {
      const found = resultat.detailsParTaux.filter((d) => d.categorie === categorie)[index];
      return found?.nombreHeures || 0;
    };

    return {
      id: agent.id,
      nomComplet: agent.nomComplet,
      poste: agent.poste,
      regime: agent.libelleRegime,
      jours: { lun: 0, mar: 0, mer: 0, jeu: 0, ven: 0, sam: 0, dim: 0 },
      realise: resultat.heuresRealiseesTotales,
      seuil: resultat.seuilReglementaire,
      hs: resultat.heuresSupplementairesTotales,
      detailsTaux: {
        hsJour12: getTauxHeures("jourOuvre", 0),
        hsJour35: getTauxHeures("jourOuvre", 1),
        hsNuit50: getTauxHeures("nuitOuvre"),
        dimFerie50: getTauxHeures("jourFerie"),
        nuitDimF100: getTauxHeures("nuitFerie"),
        tauxJourOuvreTranche1: regles.tauxJourOuvreTranche1,
        tauxJourOuvreTranche2: regles.tauxJourOuvreTranche2,
        tauxNuitOuvre: regles.tauxNuitOuvre,
        tauxJourFerie: regles.tauxJourFerie,
        tauxNuitFerie: regles.tauxNuitFerie,
      },
      tracabilite: {
        genereLe: horodatageCalcul,
        importPlanning: `${libelleSemaine}.xlsx`,
        regleAppliquee: `Seuil hebdomadaire ${resultat.seuilReglementaire} h`,
      },
    };
  }, [currentRow, horodatageCalcul, libelleSemaine, regles]);

  return (
    <div className="p-8 max-w-[1600px] mx-auto w-full flex flex-col space-y-8">
      {/* 1. En-tête de page */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-gray-200/60 pb-6">
        <div>
          <h1 className="text-2xl font-bold text-[#264387] tracking-tight">
            Tableau de bord
          </h1>
          <p className="mt-1 text-sm text-gray-600 font-medium">
            Suivi des heures supplémentaires · {selectedEntreprise} — date de référence : {libelleDateReference}
          </p>
          {entrepriseSelectionnee?.createurNom && (
            <p className="mt-1 text-xs text-gray-500">
              Entreprise créée par : {entrepriseSelectionnee.createurNom}
              {entrepriseSelectionnee.utilisateurAssigneNom ? ` · Responsable : ${entrepriseSelectionnee.utilisateurAssigneNom}` : ""}
            </p>
          )}
        </div>
        <div id="dashboard-header-actions" className="flex items-center gap-3">
          <label className="hidden items-center gap-2 rounded-[16px] border border-gray-200 bg-white px-3 py-2 text-xs font-medium text-gray-600 shadow-sm lg:flex">
            <span>Période mensuelle :</span>
            <select
              value={nombreSemainesMensuelles}
              onChange={(event) => setNombreSemainesMensuelles(Number(event.target.value) as NombreSemainesMensuelles)}
              className="bg-transparent font-semibold text-gray-900 focus:outline-none"
            >
              <option value={2}>2 semaines</option>
              <option value={3}>3 semaines</option>
              <option value={4}>4 semaines</option>
            </select>
          </label>
          <button
            type="button"
            onClick={exporterDashboard}
            className="dashboard-header-button inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 shadow-sm transition-colors"
          >
            <Download className="w-4 h-4 text-gray-500" />
            Exporter Excel
          </button>
          {peutGererEntreprise && <button
            type="button"
            onClick={preparerCloture}
            disabled={semaineCloturee || clotureEnAttente}
            className="dashboard-header-button inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[#1c6943] hover:bg-[#155435] shadow-sm transition-colors"
          >
            <CheckCircle2 className="w-4 h-4 text-white" />
            {semaineCloturee ? "Semaine clôturée" : "Clôturer la semaine"}
          </button>}
        </div>
      </div>

      {clotureEnAttente && bilanExcel && (
        <div className="fipa-card-enter flex flex-col gap-4 rounded-[24px] border border-amber-200 bg-amber-50 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 text-amber-900">
            <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="text-sm font-semibold">Le bilan de {libelleSemaine} est prêt.</p>
              <p className="mt-1 text-xs">Deux formats sont disponibles : le bilan détaillé et le bilan mensuel conforme au modèle du cabinet, construit semaine par semaine. Le premier téléchargement archive les fichiers puis réinitialise la semaine ; les agents, horaires habituels, paramètres et règles sont conservés.</p>
            </div>
          </div>
          <button
            type="button"
            hidden={!panneauBilanOuvert}
            onClick={() => genererBilanEtNettoyer("detaille")}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-[16px] bg-[#1c6943] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:-translate-y-0.5 hover:bg-[#155435] hover:shadow-md"
          >
            <Download className="h-4 w-4" />
            Bilan détaillé
          </button>
          <button
            type="button"
            hidden={!panneauBilanOuvert}
            onClick={() => genererBilanEtNettoyer("mensuel")}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-[16px] border border-[#1c6943] bg-white px-4 py-2.5 text-sm font-semibold text-[#1c6943] shadow-sm transition-all hover:-translate-y-0.5 hover:bg-emerald-50 hover:shadow-md"
          >
            <Download className="h-4 w-4" />
            Bilan mensuel
          </button>
          <button type="button" onClick={() => setPanneauBilanOuvert((ouvert) => !ouvert)} className="inline-flex shrink-0 items-center justify-center rounded-[16px] border border-amber-300 bg-white px-3 py-2.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100" aria-expanded={panneauBilanOuvert}>
            {panneauBilanOuvert ? "Masquer les options" : "Afficher les options"}
          </button>
        </div>
      )}

      {semaineCloturee && bilanExcel && (
        <div className="dashboard-closed-banner fipa-card-enter flex flex-col gap-4 rounded-[24px] border border-emerald-200 bg-emerald-50 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 text-emerald-900">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <div>
              <p className="text-sm font-semibold">{libelleSemaine} clôturée et bilan généré.</p>
              <p className="mt-1 text-xs">Les données hebdomadaires ont été nettoyées. Les deux formats restent téléchargeables ; les agents, horaires habituels, configurations de paie et règles sont conservés.</p>
              {archiveCloture && <p className="mt-1 text-[11px] text-emerald-800">Copie conservée localement le {archiveCloture.dateArchivage}.</p>}
            </div>
          </div>
          {archiveCloture && (
            <button
              type="button"
            hidden={!panneauBilanOuvert}
              onClick={restaurerArchiveCloture}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-[16px] border border-emerald-300 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-emerald-100 hover:shadow-md"
            >
              Restaurer l’archive
            </button>
          )}
          <button
            type="button"
            hidden={!panneauBilanOuvert}
            onClick={() => {
              const fileName = `LaFIPA-${libelleSemaine}-bilan-detaille.xlsx`;
              memoriserEntreprisePourFichier(fileName, entrepriseSelectionnee?.id);
              const fileSizeBytes = telechargerBilanExcel(fileName, bilanExcel.feuilleSemaine, bilanExcel.feuilleCumul, libelleSemaine, bilanExcel.feuilleAudit);
              void enregistrerExportHistorique({ fileName, exportType: "bilan-detaille", periodLabel: libelleSemaine, fileSizeBytes, apercu: [{ nom: `Décompte ${libelleSemaine}`, lignes: bilanExcel.feuilleSemaine }, { nom: `Cumul HS ${libelleSemaine}`, lignes: bilanExcel.feuilleCumul }] });
            }}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-[16px] border border-emerald-300 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-emerald-100 hover:shadow-md"
          >
            <Download className="h-4 w-4" />
            Bilan détaillé
          </button>
          <button
            type="button"
            hidden={!panneauBilanOuvert}
            onClick={() => {
              const fileName = `LaFIPA-${libelleSemaine}-bilan-mensuel.xlsx`;
              memoriserEntreprisePourFichier(fileName, entrepriseSelectionnee?.id);
              const fileSizeBytes = telechargerBilanExcelMensuel(fileName, bilanExcel.feuilleMensuelle, libelleSemaine);
              void enregistrerExportHistorique({ fileName, exportType: "bilan-mensuel", periodLabel: libelleSemaine, fileSizeBytes, apercu: [{ nom: `Bilan mensuel ${libelleSemaine}`, lignes: bilanExcel.feuilleMensuelle }] });
            }}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-[16px] border border-emerald-300 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-800 shadow-sm transition-all hover:-translate-y-0.5 hover:bg-emerald-100 hover:shadow-md"
          >
            <Download className="h-4 w-4" />
            Bilan mensuel
          </button>
          <button type="button" onClick={() => setPanneauBilanOuvert((ouvert) => !ouvert)} className="inline-flex shrink-0 items-center justify-center rounded-[16px] border border-emerald-300 bg-white px-3 py-2.5 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100" aria-expanded={panneauBilanOuvert}>
            {panneauBilanOuvert ? "Masquer les options" : "Afficher les options"}
          </button>
        </div>
      )}

      {/* 2. Rangée de 4 cartes KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <KpiCard
          title="Total HS semaine"
          value={`${totalHsSemaine.toString().replace(".", ",")} h`}
          badgeText="+8,2 % vs S29"
          badgePositive={true}
        />
        <KpiCard
          title="Agents en HS"
          value={`${agentsEnHsCount} / ${agentRowsFiltres.length}`}
          subText="sur effectif total actif"
        />
        <KpiCard
          title="Seuils appliqués"
          value={seuilsLabel}
          subText="selon les références des agents filtrés"
        />
        <KpiCard
          title="Ventilation par taux"
          value={totalHsSemaine > 0 ? "100%" : "0%"}
          isProgressBar={true}
          progressSegments={ventilationParTaux}
        />
      </div>

      {/* 3. Filtres de la période */}
      <div className="bg-white p-4 rounded-[24px] shadow-sm border border-gray-100 flex flex-wrap items-center gap-3 text-sm">
        <DashboardFilter label="Entreprise" value={selectedEntreprise} options={entreprisesDisponibles} onChange={setSelectedEntreprise} />
        <label className="flex items-center gap-2 bg-gray-50 px-3 py-2 rounded-[18px] border border-gray-200 text-gray-700 transition-all duration-200 hover:-translate-y-0.5 hover:bg-white hover:border-[#264387]/40 hover:shadow-md">
          <span className="text-xs text-gray-500 font-medium">Date :</span>
          <input type="date" value={dateReference} max={dateLocaleAujourdHuiISO()} onChange={(event) => setDateReference(event.target.value)} className="font-semibold text-gray-900 bg-transparent focus:outline-none cursor-pointer" />
        </label>
        <DashboardFilter label="Service" value={selectedService} options={servicesDisponibles} onChange={setSelectedService} />
        <DashboardFilter label="Régime" value={selectedRegime} options={regimesDisponibles} onChange={setSelectedRegime} />
        <p className="w-full text-xs text-gray-500 mt-1">La semaine est déterminée automatiquement à partir de la date sélectionnée.</p>
      </div>

      {entrepriseSelectionnee && (
        <div data-access-level={entrepriseSelectionnee.niveauAcces} className={`dashboard-access-banner fipa-card-enter rounded-[24px] border px-5 py-4 text-sm shadow-sm ${
          entrepriseSelectionnee.niveauAcces === "gestion"
            ? "border-emerald-100 bg-emerald-50/70 text-[#1c6943]"
            : entrepriseSelectionnee.niveauAcces === "consultation"
              ? "border-indigo-100 bg-indigo-50/70 text-[#264387]"
              : "border-blue-100 bg-blue-50/70 text-[#264387]"
        }`}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold">
                {entrepriseSelectionnee.niveauAcces === "gestion" ? "Gestion de l’entreprise" : entrepriseSelectionnee.niveauAcces === "consultation" ? "Consultation de l’entreprise" : "Aperçu de l’entreprise"}
              </p>
              <p className="mt-1">
                {entrepriseSelectionnee.niveauAcces === "gestion"
                  ? "Vous pouvez gérer les agents, les plannings, le calendrier et les paramètres de cette entreprise."
                  : entrepriseSelectionnee.niveauAcces === "consultation"
                    ? "Vous pouvez consulter les agents et les données détaillées, mais aucune modification n’est autorisée."
                    : "Vous pouvez voir son existence, son créateur et son responsable. Les noms des agents et les données détaillées sont réservés aux niveaux supérieurs."
                }
              </p>
            </div>
            <Link href="/agents" onClick={() => window.dispatchEvent(new Event("fipa:navigation"))} className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${entrepriseSelectionnee.niveauAcces === "gestion" ? "bg-[#1c6943] hover:bg-[#155435]" : "bg-[#264387] hover:bg-[#1d356d]"}`}>
              {entrepriseSelectionnee.niveauAcces === "gestion" ? "Gérer l’entreprise" : "Ouvrir la section Agents"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      )}

      {!planningEstDisponible && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-900">
          Aucun planning n’est chargé pour cette date. Les indicateurs sont volontairement à zéro jusqu’à l’import ou la saisie du planning correspondant.
        </div>
      )}

      {/* 4 & 5. Section Principale : Tableau (70%) et Panneau latéral (30%) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Tableau (7 cols / ~70%) */}
        <div className="lg:col-span-8 overflow-hidden rounded-[26px] border border-gray-100 bg-white shadow-sm transition-shadow duration-300 hover:shadow-md">
          <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
            <h2 className="font-semibold text-gray-900 text-base">Décompte hebdomadaire par agent</h2>
            <span className="text-xs text-gray-500 font-medium">{agentRowsFiltres.length} agents affichés</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-gray-50/70 border-b border-gray-100 text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Agent</th>
                  <th className="py-3 px-3">Régime</th>
                  <th className="py-3 px-3 text-center">Suivi</th>
                  <th className="py-3 px-2 text-center">Lun</th>
                  <th className="py-3 px-2 text-center">Mar</th>
                  <th className="py-3 px-2 text-center">Mer</th>
                  <th className="py-3 px-2 text-center">Jeu</th>
                  <th className="py-3 px-2 text-center">Ven</th>
                  <th className="py-3 px-2 text-center">Sam</th>
                  <th className="py-3 px-2 text-center">Dim</th>
                  <th className="py-3 px-3 text-center">Réalisé</th>
                  <th className="py-3 px-3 text-center">Seuil</th>
                  <th className="py-3 px-4 text-center">HS</th>
                  <th className="py-3 px-3 text-center">Détail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {agentRowsFiltres.map(({ agent, resultat, joursHeures, suivi }) => {
                  const isSelected = agent.id === activeSelectedId;
                  const hasHs = resultat.heuresSupplementairesTotales > 0;

                  return (
                    <tr
                      key={agent.id}
                      onClick={() => setSelectedAgentId(agent.id)}
                      className={`fipa-list-row cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-blue-50/60 border-l-4 border-[#264387]"
                          : "hover:bg-gray-50/80"
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-gray-900">{agent.nomComplet}</div>
                        <div className="text-xs text-gray-500">{agent.poste}</div>
                      </td>
                      <td className="py-3.5 px-3">
                        <span className="inline-block px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-700 rounded">
                          {agent.libelleRegime}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${suivi.validees === 7 ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                            {suivi.validees}/7 validées
                          </span>
                          {suivi.aControler > 0 && <span className="text-[10px] text-amber-700">{suivi.aControler} à contrôler</span>}
                          {suivi.absentes > 0 && <span className="text-[10px] text-red-700">{suivi.absentes} absent{suivi.absentes > 1 ? "s" : ""}</span>}
                        </div>
                      </td>
                      <td className="py-3.5 px-2 text-center text-gray-600">{joursHeures.lun}h</td>
                      <td className="py-3.5 px-2 text-center text-gray-600">{joursHeures.mar}h</td>
                      <td className="py-3.5 px-2 text-center text-gray-600">{joursHeures.mer}h</td>
                      <td className="py-3.5 px-2 text-center text-gray-600">{joursHeures.jeu}h</td>
                      <td className="py-3.5 px-2 text-center text-gray-600">{joursHeures.ven}h</td>
                      <td className="py-3.5 px-2 text-center text-gray-600">{joursHeures.sam}h</td>
                      <td className="py-3.5 px-2 text-center text-gray-600">{joursHeures.dim}h</td>
                      <td className="py-3.5 px-3 text-center font-semibold text-gray-900">
                        {resultat.heuresRealiseesTotales}h
                      </td>
                      <td className="py-3.5 px-3 text-center text-gray-500">
                        {resultat.seuilReglementaire}h
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-xs font-bold ${
                            hasHs
                              ? "bg-orange-100 text-orange-700 border border-orange-200"
                              : "bg-gray-100 text-gray-400"
                          }`}
                        >
                          {resultat.heuresSupplementairesTotales}h
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedAgentId(agent.id);
                            setDetailModalAgentId(agent.id);
                          }}
                          className="inline-flex items-center justify-center rounded-full border border-[#264387]/20 bg-blue-50 p-2 text-[#264387] shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#264387] hover:text-white hover:shadow-md"
                          title={`Voir le détail des heures supplémentaires de ${agent.nomComplet}`}
                          aria-label={`Voir le détail de ${agent.nomComplet}`}
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Panneau latéral (4 cols / ~30%) */}
        <div className="lg:col-span-4 sticky top-6">
          {agentDetailForPanel && <PanneauDetail agent={agentDetailForPanel as AgentData} />}
        </div>
      </div>
      {detailModalAgentId && (() => {
        const row = agentRowsFiltres.find((candidate) => candidate.agent.id === detailModalAgentId);
        if (!row) return null;
        return (
          <ModalDetailHeuresAgent
            agentName={row.agent.nomComplet}
            resultat={row.resultat}
            regles={regles}
            joursFeries={joursFeries}
            joursFeriesGouvernement={joursFeriesGouvernement}
            onClose={() => setDetailModalAgentId(null)}
          />
        );
      })()}
    </div>
  );
}
