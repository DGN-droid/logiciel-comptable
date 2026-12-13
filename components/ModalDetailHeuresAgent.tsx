"use client";

import { Eye, Moon, Sun, X } from "lucide-react";
import { ReglesMajoration } from "@/lib/calcul-hs/regles-majoration";
import { ResultatSemaine } from "@/lib/calcul-hs/types";
import { libelleCategorieHeure, libelleOrigineHeure } from "@/lib/calcul-hs/segments";

interface ModalDetailHeuresAgentProps {
  agentName: string;
  resultat: ResultatSemaine;
  regles: ReglesMajoration;
  joursFeries: string[];
  joursFeriesGouvernement: string[];
  onClose: () => void;
}
const jours = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

function heures(value: number) {
  return `${Number(value.toFixed(2)).toString().replace(".", ",")} h`;
}

function dateLocale(date: string) {
  const [annee, mois, jour] = date.split("-").map(Number);
  return new Date(annee, mois - 1, jour);
}

function estDimanche(date: string) {
  return date.length > 0 && dateLocale(date).getDay() === 0;
}

export default function ModalDetailHeuresAgent({
  agentName,
  resultat,
  regles,
  joursFeries,
  joursFeriesGouvernement,
  onClose,
}: ModalDetailHeuresAgentProps) {
  const hsJour = resultat.repartitionHeuresSupplementaires.jourOuvre + resultat.repartitionHeuresSupplementaires.jourFerie;
  const hsNuit = resultat.repartitionHeuresSupplementaires.nuitOuvre + resultat.repartitionHeuresSupplementaires.nuitFerie;
  const heuresNormales = resultat.cumulParJour.reduce((total, jour) => total + jour.heuresNormales, 0);

  const informationsJour = resultat.cumulParJour.map((jour, index) => {
    const gouvernement = joursFeriesGouvernement.includes(jour.date);
    const ferie = joursFeries.includes(jour.date);
    const dimanche = estDimanche(jour.date);
    const heuresSupJour = jour.repartitionHeuresSupplementaires.jourOuvre + jour.repartitionHeuresSupplementaires.jourFerie;
    const heuresSupNuit = jour.repartitionHeuresSupplementaires.nuitOuvre + jour.repartitionHeuresSupplementaires.nuitFerie;
    const segmentsHS = (jour.segmentsReels ?? []).filter((segment) => segment.heuresSupplementaires > 0);
    const tauxAppliques = [
      jour.heuresSupJourOuvreTranche1 > 0 ? `${regles.tauxJourOuvreTranche1}% · jour ouvré` : null,
      jour.heuresSupJourOuvreTranche2 > 0 ? `${regles.tauxJourOuvreTranche2}% · jour ouvré` : null,
      jour.repartitionHeuresSupplementaires.nuitOuvre > 0 ? `${regles.tauxNuitOuvre}% · nuit ouvrée` : null,
      jour.repartitionHeuresSupplementaires.jourFerie > 0 ? `${regles.tauxJourFerie}% · jour dimanche/férié` : null,
      jour.repartitionHeuresSupplementaires.nuitFerie > 0 ? `${regles.tauxNuitFerie}% · nuit dimanche/férié` : null,
    ].filter((taux): taux is string => Boolean(taux));

    return {
      jour,
      index,
      gouvernement,
      ferie,
      dimanche,
      heuresSupJour,
      heuresSupNuit,
      segmentsHS,
      tauxAppliques,
      libelleStatut: gouvernement ? "Férié gouvernemental" : ferie || dimanche ? (dimanche ? "Dimanche" : "Férié de base") : "Jour ouvré",
      statutClass: gouvernement ? "bg-orange-100 text-orange-800" : ferie || dimanche ? "bg-emerald-100 text-emerald-800" : "bg-gray-100 text-gray-600",
    };
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="flex max-h-[88vh] w-full max-w-[1240px] flex-col overflow-hidden rounded-[24px] border border-gray-200 bg-white shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="detail-heures-title">
        <header className="flex items-start justify-between gap-4 border-b border-gray-100 px-5 py-4">
          <div>
            <div className="flex items-center gap-2 text-[#264387]"><Eye className="h-5 w-5" /><h2 id="detail-heures-title" className="text-lg font-bold text-gray-900">Audit détaillé des heures</h2></div>
            <p className="mt-1 text-sm text-gray-500">{agentName} · lecture du lundi au dimanche</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700" aria-label="Fermer le détail"><X className="h-5 w-5" /></button>
        </header>

        <div className="overflow-y-auto p-4">
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="fipa-card-enter rounded-[24px] border border-gray-100 bg-gray-50 p-3 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-md"><p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Heures réalisées</p><p className="mt-1 text-xl font-bold text-gray-900">{heures(resultat.heuresRealiseesTotales)}</p></div>
            <div className="fipa-card-enter rounded-[24px] border border-[#264387]/15 bg-blue-50/60 p-3 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-md"><p className="text-[11px] font-bold uppercase tracking-wider text-[#264387]">Référence hebdo</p><p className="mt-1 text-xl font-bold text-gray-900">{heures(resultat.seuilReglementaire)}</p></div>
            <div className="fipa-card-enter rounded-[24px] border border-gray-100 bg-gray-50 p-3 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-md"><p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Heures normales</p><p className="mt-1 text-xl font-bold text-gray-900">{heures(heuresNormales)}</p></div>
            <div className="fipa-card-enter rounded-[24px] border border-amber-100 bg-amber-50 p-3 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-md"><div className="flex items-center gap-2 text-amber-700"><Sun className="h-4 w-4" /><p className="text-[11px] font-bold uppercase tracking-wider">HS jour</p></div><p className="mt-1 text-xl font-bold text-gray-900">{heures(hsJour)}</p></div>
            <div className="fipa-card-enter rounded-[24px] border border-indigo-100 bg-indigo-50 p-3 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-md"><div className="flex items-center gap-2 text-indigo-700"><Moon className="h-4 w-4" /><p className="text-[11px] font-bold uppercase tracking-wider">HS nuit</p></div><p className="mt-1 text-xl font-bold text-gray-900">{heures(hsNuit)}</p></div>
          </div>

          <div className="fipa-card-enter mb-4 rounded-[24px] border border-blue-100 bg-blue-50/70 p-3 text-xs text-[#264387] shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md">
            <p className="font-semibold">Comment lire ce tableau</p>
            <p className="mt-1">Chaque ligne présente les créneaux, les heures réalisées, les heures normales et les HS. Le détail HS indique maintenant la date calendaire réelle, la plage, l&apos;origine et le taux appliqué.</p>
            <p className="mt-1">Seuil réglementaire : <strong>{heures(resultat.seuilReglementaire)}</strong> · seuil effectif : <strong>{heures(resultat.seuilEffectif)}</strong> · HS automatiques des jours gouvernementaux : <strong>{heures(resultat.heuresFerieAutomatiques)}</strong>.</p>
          </div>

          <div className="fipa-card-enter overflow-x-auto rounded-[24px] border border-gray-100 bg-white shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md">
            <table className="min-w-[1050px] w-full border-collapse text-[11px] text-left">
              <thead><tr className="border-b border-gray-200 bg-gray-50/80 text-[9px] font-bold uppercase tracking-wide text-gray-500"><th className="sticky left-0 z-10 min-w-[145px] whitespace-nowrap bg-gray-50/95 px-3 py-3">Indicateur</th>{informationsJour.map(({ jour, index }) => <th key={`${jour.date}-${index}`} className="min-w-[125px] whitespace-nowrap px-3 py-3 text-center">{jours[index]}<br /><span className="font-normal normal-case">{jour.date || "Date non renseignée"}</span></th>)}<th className="min-w-[125px] whitespace-nowrap px-3 py-3 text-center">Total / référence</th></tr></thead>
              <tbody className="divide-y divide-gray-100">
                <tr className="fipa-list-row align-top"><th className="sticky left-0 z-10 bg-white px-3 py-3 font-semibold text-gray-700">Nature du jour</th>{informationsJour.map((information) => <td key={`nature-${information.index}`} className="px-3 py-3 text-center"><span className={`inline-flex rounded-full px-2 py-1 text-[9px] font-bold ${information.statutClass}`}>{information.libelleStatut}</span></td>)}<td className="px-3 py-3 text-center text-gray-500">—</td></tr>
                <tr className="fipa-list-row align-top"><th className="sticky left-0 z-10 bg-white px-3 py-3 font-semibold text-gray-700">Créneaux saisis</th>{informationsJour.map(({ jour, index }) => <td key={`creneaux-${index}`} className="px-3 py-3 text-center text-gray-600">{jour.creneaux.length > 0 ? jour.creneaux.map((creneau) => <div key={`${creneau.heureDebut}-${creneau.heureFin}`} className="whitespace-nowrap">{creneau.heureDebut} → {creneau.heureFin}</div>) : <span className="text-gray-400">Repos</span>}</td>)}<td className="px-3 py-3 text-center text-gray-500">—</td></tr>
                <tr className="fipa-list-row align-top"><th className="sticky left-0 z-10 bg-white px-3 py-3 font-semibold text-gray-700">Détail HS par date réelle</th>{informationsJour.map(({ segmentsHS, index }) => <td key={`segments-${index}`} className="px-2 py-3 text-left text-gray-600">{segmentsHS.length > 0 ? segmentsHS.map((segment, segmentIndex) => <div key={`${segment.dateReelle}-${segment.heureDebut}-${segmentIndex}`} className="mb-2 rounded-xl border border-gray-100 bg-gray-50 p-2 last:mb-0"><div className="flex items-center justify-between gap-2 font-semibold text-gray-800"><span>{segment.dateReelle}</span><span>{heures(segment.heuresSupplementaires)} · {segment.taux}%</span></div><p className="mt-1 text-[10px] text-gray-600">{segment.heureDebut} → {segment.heureFin}</p><p className="mt-1 text-[10px] font-semibold text-[#264387]">{libelleCategorieHeure(segment.categorie)}</p><p className="mt-1 text-[10px] text-gray-500">{libelleOrigineHeure(segment.origine)}</p><p className="mt-1 text-[10px] text-gray-500">{segment.explication}</p></div>) : <span className="text-gray-400">Aucune HS</span>}</td>)}<td className="px-3 py-3 text-center text-gray-500">Origine et taux de chaque HS</td></tr>
                <tr className="fipa-list-row align-top"><th className="sticky left-0 z-10 bg-white px-3 py-3 font-semibold text-gray-700">Heures réalisées</th>{informationsJour.map(({ jour, index }) => <td key={`realisees-${index}`} className="px-3 py-3 text-center font-semibold text-gray-900">{heures(jour.heuresJour)}</td>)}<td className="px-3 py-3 text-center font-bold text-gray-900">{heures(resultat.heuresRealiseesTotales)}</td></tr>
                <tr className="fipa-list-row align-top"><th className="sticky left-0 z-10 bg-white px-3 py-3 font-semibold text-gray-700">Heures normales</th>{informationsJour.map(({ jour, index }) => <td key={`normales-${index}`} className="px-3 py-3 text-center text-gray-600">{heures(jour.heuresNormales)}</td>)}<td className="px-3 py-3 text-center font-bold text-gray-900">{heures(heuresNormales)}</td></tr>
                <tr className="fipa-list-row align-top"><th className="sticky left-0 z-10 bg-white px-3 py-3 font-semibold text-gray-700">Heures supplémentaires</th>{informationsJour.map(({ jour, index }) => <td key={`hs-${index}`} className="px-3 py-3 text-center font-bold text-orange-700">{heures(jour.heuresSupplementaires)}</td>)}<td className="px-3 py-3 text-center font-bold text-orange-700">{heures(resultat.heuresSupplementairesTotales)}</td></tr>
                <tr className="fipa-list-row align-top"><th className="sticky left-0 z-10 bg-white px-3 py-3 font-semibold text-gray-700">Répartition HS</th>{informationsJour.map(({ index, heuresSupJour, heuresSupNuit }) => <td key={`repartition-${index}`} className="px-3 py-3 text-center">{heuresSupJour > 0 && <span className="mr-1 inline-flex rounded-full bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">Jour {heures(heuresSupJour)}</span>}{heuresSupNuit > 0 && <span className="inline-flex rounded-full bg-indigo-50 px-2 py-1 text-[10px] font-semibold text-indigo-800">Nuit {heures(heuresSupNuit)}</span>}{heuresSupJour <= 0 && heuresSupNuit <= 0 && <span className="text-gray-400">—</span>}</td>)}<td className="px-3 py-3 text-center font-semibold text-gray-700">Jour {heures(hsJour)} · Nuit {heures(hsNuit)}</td></tr>
                <tr className="fipa-list-row align-top"><th className="sticky left-0 z-10 bg-white px-3 py-3 font-semibold text-gray-700">Taux appliqué</th>{informationsJour.map(({ tauxAppliques, index }) => <td key={`taux-${index}`} className="px-3 py-3 text-center">{tauxAppliques.length > 0 ? <div className="flex flex-wrap justify-center gap-1">{tauxAppliques.map((taux) => <span key={taux} className="rounded-full border border-[#264387]/15 bg-blue-50 px-2 py-1 text-[10px] font-semibold text-[#264387]">{taux}</span>)}</div> : <span className="text-gray-400">Aucun taux</span>}</td>)}<td className="px-3 py-3 text-center text-gray-500">Uniquement les taux appliqués</td></tr>
                <tr className="fipa-list-row align-top"><th className="sticky left-0 z-10 bg-white px-3 py-3 font-semibold text-gray-700">Cumul / seuil effectif</th>{informationsJour.map(({ jour, index }) => <td key={`cumul-${index}`} className="whitespace-nowrap px-3 py-3 text-center text-gray-600">{heures(jour.heuresCumulees)} / {heures(resultat.seuilEffectif)}</td>)}<td className="px-3 py-3 text-center font-bold text-gray-900">Réf. {heures(resultat.seuilReglementaire)}</td></tr>
              </tbody>
            </table>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-3 text-xs text-gray-600 md:grid-cols-2">
            <div className="fipa-card-enter rounded-[24px] border border-gray-100 bg-gray-50 p-4 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md"><p className="font-bold text-gray-800">Règle jour ouvré</p><p className="mt-1">Les {regles.seuilHeuresTranche1JourOuvre} premières HS de la catégorie jour ouvré sont à {regles.tauxJourOuvreTranche1} %. Le reliquat est à {regles.tauxJourOuvreTranche2} %.</p></div>
            <div className="fipa-card-enter rounded-[24px] border border-gray-100 bg-gray-50 p-4 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md"><p className="font-bold text-gray-800">Règles nuit et férié</p><p className="mt-1">Nuit ouvrée : {regles.tauxNuitOuvre} % · jour dimanche/férié : {regles.tauxJourFerie} % · nuit dimanche/férié : {regles.tauxNuitFerie} %.</p></div>
            <div className="fipa-card-enter rounded-[24px] border border-orange-100 bg-orange-50 p-4 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md md:col-span-2"><p className="font-bold text-orange-900">Cas particulier des jours gouvernementaux</p><p className="mt-1 text-orange-800">Seuls les jours ajoutés manuellement comme déclarés par le gouvernement sont entièrement traités en HS et retirés du cumul normal. Un férié de calendrier non déclaré ou un dimanche reste dans le cumul normal et ne modifie que le taux des heures déjà supplémentaires.</p></div>
          </div>
        </div>
      </section>
    </div>
  );
}
