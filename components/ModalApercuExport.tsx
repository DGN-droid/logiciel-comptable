"use client";

import { X } from "lucide-react";

export type ApercuCell = string | number | boolean | null;

export interface ApercuFeuille {
  nom: string;
  lignes: ApercuCell[][];
}

export default function ModalApercuExport({
  fileName,
  feuilles,
  onClose,
}: {
  fileName: string;
  feuilles: ApercuFeuille[];
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="flex max-h-[88vh] w-full max-w-[1180px] flex-col overflow-hidden rounded-[26px] border border-gray-200 bg-white shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="apercu-export-title">
        <header className="flex items-center justify-between border-b border-gray-100 px-6 py-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#1c6943]">Consultation en ligne</p>
            <h2 id="apercu-export-title" className="mt-1 text-lg font-bold text-gray-900">{fileName}</h2>
            <p className="mt-1 text-xs text-gray-500">Lecture seule : aucun téléchargement n’est nécessaire pour consulter cet aperçu.</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-xl p-2 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700" aria-label="Fermer l’aperçu">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-0 space-y-6 overflow-auto bg-gray-50/70 p-5">
          {feuilles.map((feuille) => (
            <section key={feuille.nom} className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
              <h3 className="border-b border-gray-100 px-5 py-3 text-sm font-bold text-[#264387]">{feuille.nom}</h3>
              <div className="overflow-auto">
                <table className="min-w-full border-collapse text-left text-xs">
                  <tbody>
                    {feuille.lignes.map((ligne, index) => (
                      <tr key={`${feuille.nom}-${index}`} className={index === 0 ? "bg-[#264387] font-bold text-white" : "border-t border-gray-100 text-gray-700 hover:bg-emerald-50/50"}>
                        {ligne.map((cellule, celluleIndex) => (
                          <td key={`${feuille.nom}-${index}-${celluleIndex}`} className="whitespace-nowrap border-r border-gray-100 px-4 py-2.5 last:border-r-0">{cellule === null ? "" : String(cellule)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      </section>
    </div>
  );
}
