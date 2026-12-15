import * as XLSX from "xlsx-js-style";

export type ExcelPreviewRow = string[];
export type ExcelSectionType = "agents" | "planning";

export interface ExcelSection {
  headers: string[];
  data: ExcelPreviewRow[];
}

export interface ExcelSheetData {
  sheetName: string;
  rawRows: unknown[][];
  table: ExcelSection;
  agents: ExcelSection;
  planning: ExcelSection;
}

function normaliser(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function celluleVersTexte(cell: unknown) {
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    const annee = cell.getFullYear();
    const mois = String(cell.getMonth() + 1).padStart(2, "0");
    const jour = String(cell.getDate()).padStart(2, "0");
    return `${annee}-${mois}-${jour}`;
  }
  return String(cell ?? "").trim();
}

export function convertirTableauExcel(rows: unknown[][]): ExcelSection {
  const nonVides = rows
    .map((row) => row.map(celluleVersTexte))
    .filter((row) => row.some(Boolean));
  if (nonVides.length === 0) return { headers: ["Contenu"], data: [] };

  const first = nonVides[0];
  const firstText = normaliser(first.join(" "));
  const hasHeader = first.length > 1 || /nom|agent|entreprise|matricule|horaire|poste|role|regime|fonction|date/.test(firstText);
  const headers = (hasHeader ? first : first.map((_, index) => `Colonne ${index + 1}`))
    .map((value, index) => value || `Colonne ${index + 1}`);
  const data = (hasHeader ? nonVides.slice(1) : nonVides)
    .map((row) => headers.map((_, index) => row[index] ?? ""));
  return { headers, data };
}

function estEnteteAgents(texte: string) {
  return /matricule|identifiant|immatriculation|code personnel|numero personnel|employee id/.test(texte)
    && /poste|role|fonction|emploi|metier|profession|intitule|designation|qualification|duree|semaine|volume horaire|agent|employe|salarie/.test(texte);
}

function estEntetePlanning(texte: string) {
  return /date/.test(texte)
    && /heure.*debut|debut|start/.test(texte)
    && /heure.*fin|fin|end/.test(texte);
}

export function extraireSectionExcel(rows: unknown[][], type: ExcelSectionType): ExcelSection {
  const lignes = rows.map((row) => row.map(celluleVersTexte));
  const headerIndex = lignes.findIndex((row) => {
    const texte = normaliser(row.join(" "));
    return type === "agents" ? estEnteteAgents(texte) : estEntetePlanning(texte);
  });
  if (headerIndex < 0) return { headers: ["Contenu"], data: [] };

  // Les colonnes vides sont conservées pour empêcher un décalage entre les
  // titres et les valeurs des lignes Excel.
  const derniereColonne = lignes[headerIndex].reduce((dernier, cellule, index) => cellule ? index : dernier, -1);
  const headers = lignes[headerIndex]
    .slice(0, derniereColonne + 1)
    .map((header, index) => header || `Colonne ${index + 1}`);
  const data: ExcelPreviewRow[] = [];
  let lignesVides = 0;

  for (const row of lignes.slice(headerIndex + 1)) {
    if (!row.some(Boolean)) {
      lignesVides += 1;
      if (lignesVides >= 3) break;
      continue;
    }
    lignesVides = 0;
    const texte = normaliser(row.join(" "));
    if (type === "agents" && /date/.test(texte) && /heure.*debut|debut/.test(texte) && /heure.*fin|fin/.test(texte)) break;
    if (type === "agents" && /matricule|identifiant/.test(texte) && /poste|role|fonction|agent/.test(texte)) continue;
    if (type === "planning" && /matricule|identifiant/.test(texte) && /poste|role|fonction|agent/.test(texte)) break;
    data.push(headers.map((_, index) => row[index] ?? ""));
  }
  return { headers, data };
}

export function lireClasseurExcel(buffer: ArrayBuffer): ExcelSheetData[] {
  const workbook = XLSX.read(buffer, {
    type: "array",
    cellDates: true,
    cellNF: false,
    cellText: true,
  });

  return workbook.SheetNames.map((sheetName) => {
    const sheet = workbook.Sheets[sheetName];
    const rawRows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      raw: false,
      dateNF: "yyyy-mm-dd",
      defval: "",
    }) as unknown[][];
    return {
      sheetName,
      rawRows,
      table: convertirTableauExcel(rawRows),
      agents: extraireSectionExcel(rawRows, "agents"),
      planning: extraireSectionExcel(rawRows, "planning"),
    };
  });
}
