import * as XLSX from "xlsx-js-style";
import { enregistrerFichierDansDossierLocal } from "@/lib/stockage-local";
import { memoriserFichierGenere } from "@/lib/fichiers-generes";

export type ExcelCell = string | number | boolean | null;

export interface FeuilleExcel {
  nom: string;
  lignes: ExcelCell[][];
  style?: "standard" | "modeleClient";
}

function nomExcelValide(nom: string): string {
  return nom.replace(/[\\/?*\[\]:]/g, " ").slice(0, 31) || "Feuille";
}

function nomFichierXlsx(nomFichier: string): string {
  return nomFichier.replace(/\.(xls|xlsx)$/i, "") + ".xlsx";
}

function appliquerStyleModeleClient(worksheet: XLSX.WorkSheet, lignes: ExcelCell[][]) {
  const range = XLSX.utils.decode_range(worksheet["!ref"] ?? "A1");
  const bordure = {
    top: { style: "thin", color: { rgb: "D9E2F3" } },
    bottom: { style: "thin", color: { rgb: "D9E2F3" } },
    left: { style: "thin", color: { rgb: "D9E2F3" } },
    right: { style: "thin", color: { rgb: "D9E2F3" } },
  };

  for (let row = range.s.r; row <= range.e.r; row += 1) {
    const libelle = String(lignes[row]?.[0] ?? "").toLowerCase();
    const estNuit = libelle.includes("(nuit)");
    const estEntete = row === range.s.r || libelle === "horaire";
    const estTotal = libelle.includes("total") || libelle.includes("cumul") || libelle.startsWith("semaine");

    for (let column = range.s.c; column <= range.e.c; column += 1) {
      const adresse = XLSX.utils.encode_cell({ r: row, c: column });
      const cellule = worksheet[adresse] ?? { t: "s", v: "" };
      cellule.s = {
        fill: {
          patternType: "solid",
          fgColor: { rgb: estEntete ? "D9EAF7" : estNuit ? "A6CAEC" : "FFFFFF" },
        },
        font: {
          bold: estEntete || estTotal || column === 0,
          color: { rgb: "1F2937" },
        },
        alignment: {
          horizontal: column === 0 ? "left" : "center",
          vertical: "center",
          wrapText: true,
        },
        border: bordure,
      };
      worksheet[adresse] = cellule;
    }
  }

  worksheet["!rows"] = lignes.map((_, index) => ({ hpt: index === 0 ? 36 : 25 }));
  worksheet["!cols"] = [
    { wch: 24 },
    ...Array.from({ length: 7 }, () => ({ wch: 19 })),
    { wch: 17 },
    { wch: 18 },
    { wch: 13 },
    ...Array.from({ length: 5 }, () => ({ wch: 17 })),
    { wch: 4 },
    { wch: 13 },
  ];
}

function creerClasseur(feuilles: FeuilleExcel[]): XLSX.WorkBook {
  const classeur = XLSX.utils.book_new();

  feuilles.forEach((feuille) => {
    const worksheet = XLSX.utils.aoa_to_sheet(feuille.lignes);
    const nombreColonnes = Math.max(...feuille.lignes.map((ligne) => ligne.length), 1);
    worksheet["!cols"] = Array.from({ length: nombreColonnes }, (_, index) => ({
      wch: index === 0 ? 30 : index === 17 ? 14 : 18,
    }));
    worksheet["!autofilter"] = {
      ref: `A1:${XLSX.utils.encode_col(nombreColonnes - 1)}${Math.max(feuille.lignes.length, 1)}`,
    };
    if (feuille.style === "modeleClient") {
      appliquerStyleModeleClient(worksheet, feuille.lignes);
    }
    XLSX.utils.book_append_sheet(classeur, worksheet, nomExcelValide(feuille.nom));
  });

  return classeur;
}

/** Télécharge un vrai classeur .xlsx à partir d'une feuille tabulaire. */
export function telechargerExcel(
  nomFichier: string,
  lignes: ExcelCell[][],
  nomFeuille = "Décompte",
  onFichierGenere?: (fichier: Blob) => void,
): number {
  const classeur = creerClasseur([{ nom: nomFeuille, lignes }]);
  const contenu = XLSX.write(classeur, { bookType: "xlsx", type: "array", cellStyles: true });
  const blob = new Blob([contenu], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = nomFichierXlsx(nomFichier);
  lien.click();
  URL.revokeObjectURL(url);
  memoriserFichierGenere(nomFichierXlsx(nomFichier), blob);
  onFichierGenere?.(blob);
  void enregistrerFichierDansDossierLocal(blob, nomFichierXlsx(nomFichier));
  return contenu.byteLength;
}

/** Télécharge le bilan hebdomadaire et son cumul dans le même classeur. */
export function telechargerBilanExcel(
  nomFichier: string,
  feuilleSemaine: ExcelCell[][],
  feuilleCumul: ExcelCell[][],
  libelleSemaine: string,
  feuilleAudit: ExcelCell[][] = [],
  onFichierGenere?: (fichier: Blob) => void,
): number {
  const feuilles: FeuilleExcel[] = [
    // Le même style jour/nuit que le modèle mensuel :
    // ligne normale blanche, ligne « (Nuit) » bleu clair.
    { nom: `Décompte ${libelleSemaine}`, lignes: feuilleSemaine, style: "modeleClient" },
    { nom: `Cumul HS ${libelleSemaine}`, lignes: feuilleCumul, style: "modeleClient" },
  ];
  if (feuilleAudit.length > 0) {
    feuilles.push({ nom: `Audit détaillé ${libelleSemaine}`, lignes: feuilleAudit });
  }
  const classeur = creerClasseur(feuilles);
  const contenu = XLSX.write(classeur, { bookType: "xlsx", type: "array", cellStyles: true });
  const blob = new Blob([contenu], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = nomFichierXlsx(nomFichier);
  lien.click();
  URL.revokeObjectURL(url);
  memoriserFichierGenere(nomFichierXlsx(nomFichier), blob);
  onFichierGenere?.(blob);
  void enregistrerFichierDansDossierLocal(blob, nomFichierXlsx(nomFichier));
  return contenu.byteLength;
}

/** Télécharge le bilan mensuel, construit par blocs hebdomadaires selon le modèle du cabinet. */
export function telechargerBilanExcelMensuel(
  nomFichier: string,
  lignesCumul: ExcelCell[][],
  libellePeriode: string,
  onFichierGenere?: (fichier: Blob) => void,
): number {
  const classeur = creerClasseur([
    { nom: `Bilan mensuel ${libellePeriode}`, lignes: lignesCumul, style: "modeleClient" },
  ]);
  const contenu = XLSX.write(classeur, { bookType: "xlsx", type: "array", cellStyles: true });
  const blob = new Blob([contenu], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = nomFichierXlsx(nomFichier);
  lien.click();
  URL.revokeObjectURL(url);
  memoriserFichierGenere(nomFichierXlsx(nomFichier), blob);
  onFichierGenere?.(blob);
  void enregistrerFichierDansDossierLocal(blob, nomFichierXlsx(nomFichier));
  return contenu.byteLength;
}
