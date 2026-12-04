"use client";

import React, { useEffect, useState } from "react";
import { Clock, Plus, Trash, X } from "lucide-react";
import { Creneau } from "@/lib/plannings-data";
import { StatutSuiviJour } from "@/lib/suivi-heures";
import { decouperCreneauJourNuit, timeToMinutes } from "@/lib/calcul-hs/decoupage-jour-nuit";

interface SuiviInitial {
  statut: StatutSuiviJour;
  statutNuit?: StatutSuiviJour;
  note: string;
}

function calculerDureeCreneaux(creneaux: Creneau[]): number {
  const duree = creneaux.reduce((total, creneau) => {
    const debut = timeToMinutes(creneau.debut);
    let fin = timeToMinutes(creneau.fin);
    if (fin <= debut) fin += 24 * 60;
    return total + (fin - debut) / 60;
  }, 0);

  return Number(duree.toFixed(2));
}

function calculerVentilationCreneaux(creneaux: Creneau[]): { heuresJour: number; heuresNuit: number } {
  const ventilation = creneaux.reduce(
    (total, creneau) => {
      const decoupage = decouperCreneauJourNuit(creneau.debut, creneau.fin);
      return {
        heuresJour: total.heuresJour + decoupage.heuresJour,
        heuresNuit: total.heuresNuit + decoupage.heuresNuit,
      };
    },
    { heuresJour: 0, heuresNuit: 0 },
  );

  return {
    heuresJour: Number(ventilation.heuresJour.toFixed(2)),
    heuresNuit: Number(ventilation.heuresNuit.toFixed(2)),
  };
}

interface ModalEditCelluleProps {
  isOpen: boolean;
  onClose: () => void;
  agentNom: string;
  jourNom: string;
  creneauxInitiaux: Creneau[];
  heuresRealiseesJourInitiales?: number;
  heuresRealiseesNuitInitiales?: number;
  heuresRealiseesJourManuellementInitiales?: boolean;
  heuresRealiseesNuitManuellementInitiales?: boolean;
  suiviInitial: SuiviInitial;
  joursCiblesNombre: number;
  onSave: (
    creneaux: Creneau[],
    suivi: SuiviInitial,
    heuresRealisees: number | null,
    heuresRealiseesManuellement: boolean,
    heuresRealiseesJour: number | null,
    heuresRealiseesNuit: number | null,
    heuresRealiseesJourManuellement: boolean,
    heuresRealiseesNuitManuellement: boolean,
    appliquerTousLesJours: boolean,
    appliquerStatutTousLesJours: boolean,
  ) => void;
}

const statuts: Array<{ value: StatutSuiviJour; label: string; description: string }> = [
  { value: "a_renseigner", label: "À renseigner", description: "La journée n’a pas encore été contrôlée" },
  { value: "en_cours", label: "En cours", description: "La journée n’est pas encore terminée" },
  { value: "valide", label: "Journée validée", description: "Les heures ont été vérifiées" },
  { value: "absent", label: "Absent", description: "Aucune heure travaillée ce jour" },
];

export default function ModalEditCellule({
  isOpen,
  onClose,
  agentNom,
  jourNom,
  creneauxInitiaux,
  heuresRealiseesJourInitiales,
  heuresRealiseesNuitInitiales,
  heuresRealiseesJourManuellementInitiales,
  heuresRealiseesNuitManuellementInitiales,
  suiviInitial,
  joursCiblesNombre,
  onSave,
}: ModalEditCelluleProps) {
  const [creneaux, setCreneaux] = useState<Creneau[]>(creneauxInitiaux);
  const ventilationInitiale = calculerVentilationCreneaux(creneauxInitiaux);
  const [heuresRealiseesJour, setHeuresRealiseesJour] = useState<number | "">(
    heuresRealiseesJourInitiales ?? ventilationInitiale.heuresJour,
  );
  const [heuresRealiseesNuit, setHeuresRealiseesNuit] = useState<number | "">(
    heuresRealiseesNuitInitiales ?? ventilationInitiale.heuresNuit,
  );
  const [heuresRealiseesJourManuellement, setHeuresRealiseesJourManuellement] = useState(heuresRealiseesJourManuellementInitiales ?? false);
  const [heuresRealiseesNuitManuellement, setHeuresRealiseesNuitManuellement] = useState(heuresRealiseesNuitManuellementInitiales ?? false);
  const [statut, setStatut] = useState<StatutSuiviJour>(suiviInitial.statut);
  const [statutNuit, setStatutNuit] = useState<StatutSuiviJour>(suiviInitial.statutNuit ?? "a_renseigner");
  const [note, setNote] = useState(suiviInitial.note);
  const [appliquerTousLesJours, setAppliquerTousLesJours] = useState(false);
  const [appliquerStatutTousLesJours, setAppliquerStatutTousLesJours] = useState(false);

  useEffect(() => {
    setCreneaux([...creneauxInitiaux]);
    const ventilation = calculerVentilationCreneaux(creneauxInitiaux);
    setHeuresRealiseesJour(heuresRealiseesJourInitiales ?? ventilation.heuresJour);
    setHeuresRealiseesNuit(heuresRealiseesNuitInitiales ?? ventilation.heuresNuit);
    setHeuresRealiseesJourManuellement(heuresRealiseesJourManuellementInitiales ?? false);
    setHeuresRealiseesNuitManuellement(heuresRealiseesNuitManuellementInitiales ?? false);
    setStatut(suiviInitial.statut);
    setStatutNuit(suiviInitial.statutNuit ?? "a_renseigner");
    setNote(suiviInitial.note);
    setAppliquerTousLesJours(false);
    setAppliquerStatutTousLesJours(false);
  }, [creneauxInitiaux, heuresRealiseesJourInitiales, heuresRealiseesNuitInitiales, heuresRealiseesJourManuellementInitiales, heuresRealiseesNuitManuellementInitiales, suiviInitial, isOpen]);

  useEffect(() => {
    const ventilation = calculerVentilationCreneaux(creneaux);
    if (!heuresRealiseesJourManuellement) setHeuresRealiseesJour(ventilation.heuresJour);
    if (!heuresRealiseesNuitManuellement) setHeuresRealiseesNuit(ventilation.heuresNuit);
  }, [creneaux, heuresRealiseesJourManuellement, heuresRealiseesNuitManuellement]);

  if (!isOpen) return null;

  const ajouterCreneau = () => {
    setCreneaux((prev) => [
      ...prev,
      { id: Date.now().toString(), debut: "08:00", fin: "17:30" },
    ]);
  };

  const supprimerCreneau = (id: string) => {
    setCreneaux((prev) => prev.filter((creneau) => creneau.id !== id));
  };

  const modifierCreneau = (id: string, champ: "debut" | "fin", valeur: string) => {
    setCreneaux((prev) => prev.map((creneau) => (
      creneau.id === id ? { ...creneau, [champ]: valeur } : creneau
    )));
  };

  const enregistrer = (event: React.FormEvent) => {
    event.preventDefault();
    const dureeCreneaux = calculerDureeCreneaux(creneaux);
    const ventilationAutomatique = calculerVentilationCreneaux(creneaux);
    const heuresJourNumeriques = heuresRealiseesJour === "" ? ventilationAutomatique.heuresJour : Number(heuresRealiseesJour);
    const heuresNuitNumeriques = heuresRealiseesNuit === "" ? ventilationAutomatique.heuresNuit : Number(heuresRealiseesNuit);
    const heuresRealiseesNumeriques = heuresJourNumeriques + heuresNuitNumeriques;

    if (heuresJourNumeriques < 0 || heuresNuitNumeriques < 0 || heuresJourNumeriques > ventilationAutomatique.heuresJour + 0.0001 || heuresNuitNumeriques > ventilationAutomatique.heuresNuit + 0.0001 || heuresRealiseesNumeriques > dureeCreneaux + 0.0001) {
      alert(`Les heures réalisées doivent être comprises entre 0 h et ${dureeCreneaux.toFixed(2)} h, selon les créneaux saisis.`);
      return;
    }

    onSave(
      creneaux,
      { statut, statutNuit, note },
      heuresRealiseesNumeriques,
      heuresRealiseesJourManuellement || heuresRealiseesNuitManuellement,
      heuresJourNumeriques,
      heuresNuitNumeriques,
      heuresRealiseesJourManuellement,
      heuresRealiseesNuitManuellement,
      appliquerTousLesJours,
      appliquerStatutTousLesJours,
    );
    onClose();
  };

  const ventilationAutomatique = calculerVentilationCreneaux(creneaux);
  const comporteUnCreneauDeJour = ventilationAutomatique.heuresJour > 0;
  const comporteUnCreneauDeNuit = ventilationAutomatique.heuresNuit > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-[24px] border border-gray-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50/50 px-6 py-5">
          <div className="flex items-center gap-2 text-[#264387]">
            <Clock className="h-5 w-5" />
            <h3 className="text-base font-bold text-gray-900">Suivi de la journée</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={enregistrer} className="space-y-5 p-6">
          <div className="space-y-1 rounded-2xl border border-blue-100 bg-blue-50/60 p-4">
            <p className="text-xs font-medium text-blue-900"><span className="font-bold">Agent :</span> {agentNom}</p>
            <p className="text-xs font-medium text-blue-900"><span className="font-bold">Jour :</span> {jourNom}</p>
          </div>

          {!comporteUnCreneauDeJour && !comporteUnCreneauDeNuit && (
          <div>
            <label htmlFor="statut-suivi" className="mb-2 block text-xs font-semibold uppercase tracking-wider text-gray-700">
              Statut de la journée
            </label>
            <select
              id="statut-suivi"
              value={statut}
              onChange={(event) => setStatut(event.target.value as StatutSuiviJour)}
              className="w-full rounded-[14px] border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-900 focus:border-[#264387] focus:outline-none focus:ring-1 focus:ring-[#264387]"
            >
              {statuts.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <p className="mt-1 text-xs text-gray-500">{statuts.find((option) => option.value === statut)?.description}</p>
          </div>
          )}

          {joursCiblesNombre > 1 && (
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50/60 p-3">
              <input
                type="checkbox"
                checked={appliquerStatutTousLesJours}
                onChange={(event) => setAppliquerStatutTousLesJours(event.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#264387]"
              />
              <span>
                <span className="block text-sm font-semibold text-[#264387]">Appliquer le même statut aux {joursCiblesNombre} jours travaillés</span>
                <span className="mt-0.5 block text-xs text-blue-800">Le statut « {statuts.find((option) => option.value === statut)?.label} » sera copié sur les jours habituels de cet agent.</span>
              </span>
            </label>
          )}

          <div className="space-y-3">
            <label className={["block text-xs font-semibold uppercase tracking-wider text-gray-700", !comporteUnCreneauDeJour && !comporteUnCreneauDeNuit ? "hidden" : ""].join(" ")}>
              Heures réellement déclarées
            </label>
            <p className="text-xs text-gray-500">Les valeurs sont calculées automatiquement à partir des créneaux et restent modifiables séparément.</p>
            <div className={["grid grid-cols-1 gap-4 transition-all duration-300 ease-out sm:grid-cols-2", !comporteUnCreneauDeJour && !comporteUnCreneauDeNuit ? "hidden" : ""].join(" ")}>
              {comporteUnCreneauDeJour && (
              <div className="animate-in fade-in slide-in-from-bottom-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 duration-300">
                <span className="block text-xs font-semibold uppercase tracking-wider text-amber-900">Heures réellement travaillées de jour</span>
                <span className="mt-1 block text-[10px] text-amber-800">Créneaux compris entre 05:00 et 21:00.</span>
                <input type="number" min="0" max={ventilationAutomatique.heuresJour} step="0.25" value={heuresRealiseesJour} onChange={(event) => { const valeur = event.target.value; if (valeur === "") { setHeuresRealiseesJourManuellement(false); setHeuresRealiseesJour(ventilationAutomatique.heuresJour); return; } setHeuresRealiseesJourManuellement(true); setHeuresRealiseesJour(Number(valeur)); }} className="mt-2 w-full rounded-[14px] border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-gray-900 focus:border-[#264387] focus:outline-none focus:ring-1 focus:ring-[#264387]" />
                <span className="mt-1 block text-[10px] text-gray-500">{heuresRealiseesJourManuellement ? "Saisie manuelle" : "Calcul automatique"}</span>
                <div className="mt-4 border-t border-amber-200 pt-3">
                  <label htmlFor="statut-suivi-jour" className="mb-2 block text-[10px] font-semibold uppercase tracking-wider text-amber-900">Statut de la journÃ©e</label>
                  <select id="statut-suivi-jour" value={statut} onChange={(event) => setStatut(event.target.value as StatutSuiviJour)} className="w-full rounded-[14px] border border-amber-300 bg-white px-3 py-2 text-sm font-medium text-gray-900 focus:border-[#264387] focus:outline-none focus:ring-1 focus:ring-[#264387]">
                    {statuts.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                  <p className="mt-1 text-xs text-gray-500">{statuts.find((option) => option.value === statut)?.description}</p>
                </div>
              </div>
              )}
              {comporteUnCreneauDeNuit && (
              <div className="animate-in fade-in slide-in-from-bottom-2 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 duration-300">
                <span className="block text-xs font-semibold uppercase tracking-wider text-indigo-900">Heures réellement travaillées de nuit</span>
                <span className="mt-1 block text-[10px] text-indigo-800">Créneaux compris entre 21:00 et 05:00.</span>
                <input type="number" min="0" max={ventilationAutomatique.heuresNuit} step="0.25" value={heuresRealiseesNuit} onChange={(event) => { const valeur = event.target.value; if (valeur === "") { setHeuresRealiseesNuitManuellement(false); setHeuresRealiseesNuit(ventilationAutomatique.heuresNuit); return; } setHeuresRealiseesNuitManuellement(true); setHeuresRealiseesNuit(Number(valeur)); }} className="mt-2 w-full rounded-[14px] border border-indigo-300 bg-white px-3 py-2 text-sm font-semibold text-gray-900 focus:border-[#264387] focus:outline-none focus:ring-1 focus:ring-[#264387]" />
                <span className="mt-1 block text-[10px] text-gray-500">{heuresRealiseesNuitManuellement ? "Saisie manuelle" : "Calcul automatique"}</span>
                <span className="mt-3 block text-[10px] font-semibold uppercase tracking-wider text-gray-700">Statut de la nuit</span>
                <select
                  id="statut-suivi-nuit"
                  value={statutNuit}
                  onChange={(event) => setStatutNuit(event.target.value as StatutSuiviJour)}
                  className="mt-1 w-full rounded-[14px] border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-900 focus:border-[#264387] focus:outline-none focus:ring-1 focus:ring-[#264387]"
                >
                  {statuts.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
                <span className="mt-1 block text-xs text-gray-500">{statuts.find((option) => option.value === statutNuit)?.description}</span>
              </div>
              )}
            </div>
            <p className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700">Total réellement travaillé : {Number((Number(heuresRealiseesJour || 0) + Number(heuresRealiseesNuit || 0)).toFixed(2))} h</p>
            {creneaux.length === 0 && (
              <p className="rounded-2xl border border-dashed border-gray-300 px-3 py-3 text-sm text-gray-500">
                Aucun créneau déclaré pour cette journée.
              </p>
            )}
            {creneaux.map((creneau) => (
              <div key={creneau.id} className="flex items-center gap-2 rounded-2xl border border-gray-200 bg-gray-50 p-3">
                <div className="grid flex-1 grid-cols-2 gap-2">
                  <label>
                    <span className="mb-1 block text-[10px] text-gray-500">Début</span>
                    <input type="time" required value={creneau.debut} onChange={(event) => modifierCreneau(creneau.id, "debut", event.target.value)} className="w-full rounded-[14px] border border-gray-300 bg-white px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-[#264387]" />
                  </label>
                  <label>
                    <span className="mb-1 block text-[10px] text-gray-500">Fin</span>
                    <input type="time" required value={creneau.fin} onChange={(event) => modifierCreneau(creneau.id, "fin", event.target.value)} className="w-full rounded-[14px] border border-gray-300 bg-white px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-[#264387]" />
                    <div className="col-span-2 flex flex-wrap items-center gap-1.5 pt-1" aria-live="polite">
                      {creneau.debut && creneau.fin && (() => {
                        const ventilation = decouperCreneauJourNuit(creneau.debut, creneau.fin);
                        return (
                          <>
                            {ventilation.heuresJour > 0 && <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">Jour · {ventilation.heuresJour} h</span>}
                            {ventilation.heuresNuit > 0 && <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-800">Nuit · {ventilation.heuresNuit} h</span>}
                          </>
                        );
                      })()}
                      <span className="text-[10px] text-gray-500">Créneau planifié · Jour 05:00–21:00 · Nuit 21:00–05:00</span>
                    </div>
                  </label>
                </div>
                <button type="button" onClick={() => supprimerCreneau(creneau.id)} className="mt-4 p-2 text-gray-400 transition-colors hover:text-red-600" title="Supprimer ce créneau">
                  <Trash className="h-4 w-4" />
                </button>
              </div>
            ))}
            <button type="button" onClick={ajouterCreneau} className="inline-flex items-center gap-1.5 pt-1 text-xs font-semibold text-[#264387] transition-colors hover:text-[#1c6943]">
              <Plus className="h-4 w-4" />
              Ajouter un créneau
            </button>
          </div>

          <label className="block">
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-gray-700">Note du comptable</span>
            <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} placeholder="Ex. heures confirmées avec le responsable..." className="w-full resize-none rounded-[14px] border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-[#264387] focus:outline-none focus:ring-1 focus:ring-[#264387]/20" />
          </label>

          {joursCiblesNombre > 1 && (
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3">
              <input
                type="checkbox"
                checked={appliquerTousLesJours}
                onChange={(event) => setAppliquerTousLesJours(event.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#1c6943]"
              />
              <span>
                <span className="block text-sm font-semibold text-[#1c6943]">Appliquer le même horaire aux {joursCiblesNombre} jours travaillés</span>
                <span className="mt-0.5 block text-xs text-emerald-800">Les horaires seront copiés sur les jours habituels de cet agent. Leur validation pourra ensuite être faite jour par jour.</span>
              </span>
            </label>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-gray-100 pt-4">
            <button type="button" onClick={onClose} className="rounded-[14px] bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-700 transition-colors hover:bg-gray-200">Annuler</button>
            <button type="submit" className="rounded-[14px] bg-[#1c6943] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#155435]">Enregistrer la journée</button>
          </div>
        </form>
      </div>
    </div>
  );
}
