"use client";

import { useMemo, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, CheckCircle2, FileCode2, FileSpreadsheet, FileText, Info, Loader2, UploadCloud, X } from "lucide-react";
import * as XLSX from "xlsx-js-style";
import { useDonnees, type AgentCreationInput, type PlanningCreationInput } from "@/contexts/DonneesContext";
import { enregistrerExportHistorique } from "@/lib/historique-exports";
import { telechargerExcel, type ExcelCell } from "@/lib/export-excel";
import { envoyerFichierVersNeon } from "@/lib/fichiers-client";
import { memoriserFichierGenere } from "@/lib/fichiers-generes";
import { enregistrerFichierDansDossierLocal, sauvegarderFichierImporteLocalement } from "@/lib/stockage-local";
import ModalNouvelleEntreprise from "@/components/ModalNouvelleEntreprise";
import type { Entreprise } from "@/lib/donnees-mock";

type PreviewRow = string[];

interface ImportPreview {
  fileName: string;
  format: string;
  headers: string[];
  rows: PreviewRow[];
  entreprise: string;
  agents: AgentCreationInput[];
  plannings: PlanningCreationInput[];
  roles: string[];
  horairesDetectes: number;
  reglesIgnorees: string[];
}

const joursOuvres = ["lun", "mar", "mer", "jeu", "ven"] as const;

function normaliser(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

type ChampImport = "entreprise" | "agent" | "matricule" | "poste" | "regime" | "duree" | "salaire" | "statut" | "date" | "debut" | "fin";

const dictionnaireImport: Record<ChampImport, string[]> = {
  entreprise: ["entreprise", "societe", "raison sociale", "nom de la societe", "organisation", "company", "organization", "employeur"],
  agent: ["agent", "nom complet", "nom et prenom", "identite", "identite complete", "employe", "salarie", "personnel", "collaborateur", "travailleur", "full name", "employee name", "worker", "staff"],
  matricule: ["matricule", "id agent", "identifiant agent", "identifiant", "code agent", "code personnel", "numero personnel", "no personnel", "no salarie", "employee id", "worker id", "registration number"],
  poste: ["poste", "poste occupe", "intitule du poste", "intitule", "fonction", "fonction exercee", "emploi", "emploi occupe", "metier", "profession", "role", "role du salarie", "qualification", "designation", "position", "titre", "job title", "occupation", "job", "title"],
  regime: ["regime", "libelle du regime", "type de regime", "equivalence", "categorie", "categorie salariale", "classification", "convention", "statut contractuel", "grade", "echelon", "code regime", "pay grade", "employment category"],
  duree: ["duree", "duree hebdomadaire", "duree du travail", "temps de travail", "temps hebdomadaire", "horaire hebdomadaire", "volume horaire", "nombre d heures", "heures hebdo", "heures par semaine", "quota horaire", "weekly hours", "hours per week", "work hours"],
  salaire: ["salaire", "salaire de base", "salaire mensuel", "remuneration", "traitement", "appointements", "montant mensuel", "paie", "brut mensuel", "net mensuel", "monthly salary", "base salary", "wage"],
  statut: ["statut", "etat", "situation", "actif", "inactif", "status", "state", "employment status"],
  date: ["date", "date du jour", "jour date", "date travail", "date de travail", "work date"],
  debut: ["heure de debut", "debut", "heure debut", "heure entree", "heure d entree", "prise de poste", "start time", "clock in"],
  fin: ["heure de fin", "fin", "heure fin", "heure sortie", "fin de poste", "end time", "clock out"],
};

function scoreEnteteImport(header: string, alias: string) {
  const value = normaliser(header).replace(/[._:/\\-]+/g, " ").replace(/\s+/g, " ").trim();
  const target = normaliser(alias).replace(/[._:/\\-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!value || !target) return 0;
  if (value === target) return 100;
  if (value.includes(target)) return 80;
  const tokens = target.split(" ").filter((token) => token.length > 2);
  const matched = tokens.filter((token) => value.includes(token)).length;
  return tokens.length > 0 && matched === tokens.length ? 65 : matched > 0 ? 25 : 0;
}

function trouverColonneImport(headers: string[], champ: ChampImport) {
  let meilleurIndex = -1;
  let meilleurScore = 0;
  for (let index = 0; index < headers.length; index += 1) {
    const score = Math.max(...dictionnaireImport[champ].map((alias) => scoreEnteteImport(headers[index], alias)));
    if (score > meilleurScore) {
      meilleurScore = score;
      meilleurIndex = index;
    }
  }
  return meilleurIndex;
}

function echapperXml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function telechargerBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
  memoriserFichierGenere(fileName, blob);
  void enregistrerFichierDansDossierLocal(blob, fileName);
  return blob.size;
}

function convertirTableau(rows: unknown[][]): { headers: string[]; data: PreviewRow[] } {
  const nonVides = rows
    .map((row) => row.map((cell) => String(cell ?? "").trim()))
    .filter((row) => row.some(Boolean));
  if (nonVides.length === 0) return { headers: ["Contenu"], data: [] };
  const first = nonVides[0];
  const hasHeader = first.length > 1 || /nom|agent|entreprise|matricule|horaire|poste|role|régime/i.test(first.join(" "));
  const headers = (hasHeader ? first : first.map((_, index) => `Colonne ${index + 1}`)).map((value, index) => value || `Colonne ${index + 1}`);
  const data = (hasHeader ? nonVides.slice(1) : nonVides).map((row) => headers.map((_, index) => row[index] ?? ""));
  return { headers, data };
}

function convertirTexte(text: string): { headers: string[]; data: PreviewRow[] } {
  const lines = text.replace(/\r/g, "").split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length === 0) return { headers: ["Contenu"], data: [] };
  // Word et certains PDF extraient les cellules d’un tableau une par une,
  // sans séparateur. On reconstitue ici le tableau connu de l’export FIPA.
  const headerStart = lines.findIndex((line, index) =>
    normaliser(line) === "entreprise"
    && normaliser(lines[index + 1] ?? "") === "agent"
    && normaliser(lines[index + 2] ?? "") === "matricule",
  );
  if (headerStart >= 0) {
    // L'export Word de la plateforme contient sept colonnes. On ne fixe pas
    // la largeur à l'avance : cela permet aussi de lire un document qui
    // contient quelques colonnes supplémentaires avant « Statut ».
    const statutOffset = lines
      .slice(headerStart + 3, headerStart + 15)
      .findIndex((line) => normaliser(line) === "statut");
    if (statutOffset >= 0) {
      const headers = lines.slice(headerStart, headerStart + 3 + statutOffset + 1);
      const values = lines.slice(headerStart + headers.length);
      const firstStatusIndex = values.findIndex((value) => /^(actif|inactif)$/i.test(normaliser(value)));
      const largeurLigne = firstStatusIndex + 1;
      if (largeurLigne >= headers.length && firstStatusIndex >= 0) {
        const data: PreviewRow[] = [];
        for (let index = 0; index + largeurLigne <= values.length; index += largeurLigne) {
          const row = values.slice(index, index + largeurLigne);
          if (row.length >= headers.length) data.push(row.slice(0, headers.length));
        }
        if (data.length > 0) return { headers, data };
      }
    }
  }
  const separator = lines.some((line) => line.includes("\t")) ? "\t" : lines.some((line) => line.includes(";")) ? ";" : "|";
  return convertirTableau(lines.map((line) => line.includes(separator) ? line.split(separator).map((cell) => cell.trim()) : [line]));
}

function convertirXml(text: string) {
  const pairs = Array.from(text.matchAll(/<([A-Za-z_][\w:.-]*)[^>]*>([^<]*)<\/\1>/g))
    .map((match) => [match[1].split(":").pop() ?? match[1], match[2].trim()])
    .filter((pair) => pair[1]);
  return pairs.length > 0 ? { headers: ["Champ", "Valeur"], data: pairs } : convertirTexte(text.replace(/<[^>]+>/g, " "));
}

function convertirTexteRobuste(text: string): { headers: string[]; data: PreviewRow[] } {
  const lignes = text.replace(/\r/g, "").split("\n").map((ligne) => ligne.replace(/\u00a0/g, " ").trim()).filter(Boolean);
  const debutAgents = lignes.findIndex((ligne, index) => {
    const suivant = normaliser(lignes[index + 1] ?? "");
    const suivantDeux = normaliser(lignes[index + 2] ?? "");
    return normaliser(ligne) === "entreprise" && /agent|employe|personnel|salarie/.test(suivant) && /matricule|identifiant|code/.test(suivantDeux);
  });
  if (debutAgents >= 0) {
    const finEntetes = lignes.slice(debutAgents + 3, debutAgents + 16).findIndex((ligne) => normaliser(ligne).includes("statut"));
    if (finEntetes >= 0) {
      const headers = lignes.slice(debutAgents, debutAgents + 3 + finEntetes + 1);
      const valeurs = lignes.slice(debutAgents + headers.length);
      const data: PreviewRow[] = [];
      for (let index = 0; index + headers.length <= valeurs.length; index += headers.length) {
        if (normaliser(valeurs[index] ?? "") === "planning") break;
        const ligne = valeurs.slice(index, index + headers.length);
        if (ligne.some(Boolean)) data.push(ligne);
      }
      if (data.length > 0) return { headers, data };
    }
  }
  const pdfRows = convertirLignesPdfAgents(lignes);
  return pdfRows ?? convertirTexte(text);
}

function convertirLignesPdfAgents(lignes: string[]): { headers: string[]; data: PreviewRow[] } | null {
  const enteteIndex = lignes.findIndex((ligne) => {
    const valeur = normaliser(ligne);
    return valeur.includes("entreprise") && valeur.includes("agent") && valeur.includes("matricule") && valeur.includes("poste") && valeur.includes("statut");
  });
  if (enteteIndex < 0) return null;
  const candidates = lignes.filter((ligne) => /\b(actif|inactif)\s*$/i.test(ligne) && /\b\d{5,8}\b/.test(ligne));
  if (candidates.length === 0) return null;
  const prefixes = candidates.map((ligne) => {
    const withoutStatus = ligne.replace(/\b(actif|inactif)\s*$/i, "").trim();
    const matricule = withoutStatus.match(/\b\d{5,8}\b/);
    return matricule ? withoutStatus.slice(0, matricule.index).trim().split(/\s+/) : [];
  }).filter((prefix) => prefix.length > 0);
  const reference = prefixes[0] ?? [];
  let companyTokens: string[] = [];
  for (let length = 1; length <= reference.length; length += 1) {
    const candidate = reference.slice(0, length).join(" ");
    const occurrences = prefixes.filter((prefix) => prefix.slice(0, length).join(" ") === candidate).length;
    if (occurrences / prefixes.length >= 0.8) companyTokens = reference.slice(0, length);
  }
  const company = companyTokens.length >= 2 ? companyTokens.join(" ") : "";
  const headers = ["Entreprise", "Agent / nom complet", "Matricule", "Poste / fonction", "Régime / catégorie", "Durée hebdomadaire", "Salaire mensuel", "Statut"];
  const data = candidates.flatMap((ligne) => {
    const statusMatch = ligne.match(/\b(actif|inactif)\s*$/i);
    if (!statusMatch) return [];
    const status = statusMatch[1][0].toUpperCase() + statusMatch[1].slice(1).toLowerCase();
    const withoutStatus = ligne.slice(0, statusMatch.index).trim();
    const matriculeMatch = withoutStatus.match(/\b\d{5,8}\b/);
    if (!matriculeMatch || matriculeMatch.index === undefined) return [];
    const prefix = withoutStatus.slice(0, matriculeMatch.index).trim();
    const agent = company && prefix.startsWith(`${company} `) ? prefix.slice(company.length).trim() : prefix;
    const afterMatricule = withoutStatus.slice(matriculeMatch.index + matriculeMatch[0].length).trim();
    const dureeMatch = afterMatricule.match(/\b((?:2[0-9]|3[0-9]|4[0-9]|5[0-9]|60)(?:[.,]\d+)?)\s*(?:h|heures?|hrs?)?\b/i);
    if (!dureeMatch || dureeMatch.index === undefined) return [];
    const roleRegime = afterMatricule.slice(0, dureeMatch.index).trim();
    const regimeMatch = roleRegime.match(/\b(standard|équivalence(?:\s+[A-Za-zÀ-ÿ]+)*|equivalence(?:\s+[A-Za-zÀ-ÿ]+)*)\b/i);
    const regime = regimeMatch?.[1] ?? "Standard";
    const poste = (regimeMatch ? roleRegime.slice(0, regimeMatch.index).trim() : roleRegime) || "Administratif";
    const salaire = afterMatricule.slice(dureeMatch.index + dureeMatch[0].length).match(/\b[\d\s.,]+\b/)?.[0]?.trim() ?? "";
    return [[company, agent, matriculeMatch[0], poste, regime, `${dureeMatch[1]} h`, salaire, status]];
  });
  return data.length > 0 ? { headers, data } : null;
}

function extraireSectionFeuille(rows: unknown[][], type: "agents" | "planning") {
  const lignes = rows.map((row) => row.map((cell) => String(cell ?? "").trim()));
  const headerIndex = lignes.findIndex((row) => {
    const texte = normaliser(row.join(" "));
    if (type === "agents") return /matricule|identifiant|immatriculation|code personnel|numero personnel/.test(texte) && /poste|role|fonction|emploi|metier|profession|intitule|designation|qualification|duree|semaine|volume horaire/.test(texte);
    return /date/.test(texte) && /heure.*debut|debut/.test(texte) && /heure.*fin|fin/.test(texte);
  });
  if (headerIndex < 0) return { headers: ["Contenu"], data: [] as PreviewRow[] };
  const headers = lignes[headerIndex].filter(Boolean);
  const data: PreviewRow[] = [];
  for (const row of lignes.slice(headerIndex + 1)) {
    if (!row.some(Boolean)) break;
    if (normaliser(row.join(" ")).includes("matricule") && type === "agents") break;
    data.push(headers.map((_, index) => row[index] ?? ""));
  }
  return { headers, data };
}

function valeurDansLigne(headers: string[], row: PreviewRow, candidats: string[]) {
  const liste = normaliser(candidats.join(" "));
  const champ: ChampImport | null = liste.includes("poste") || liste.includes("role") || liste.includes("fonction") ? "poste"
    : liste.includes("regime") || liste.includes("equivalence") ? "regime"
      : liste.includes("duree") || liste.includes("semaine") || liste.includes("heures") ? "duree"
        : liste.includes("salaire") || liste.includes("paie") ? "salaire"
          : liste.includes("matricule") || liste.includes("identifiant") ? "matricule"
            : null;
  const dictionnaireIndex = champ ? trouverColonneImport(headers, champ) : -1;
  if (dictionnaireIndex >= 0) return row[dictionnaireIndex]?.trim() ?? "";
  const candidatsEtendus = candidats.flatMap((candidate) => {
    const normalise = normaliser(candidate);
    if (["poste", "role", "fonction"].some((mot) => normalise.includes(mot))) return [candidate, "emploi", "metier", "position", "qualification"];
    if (["duree", "semaine", "heures"].some((mot) => normalise.includes(mot))) return [candidate, "heures par semaine", "volume horaire", "horaire hebdomadaire", "temps de travail"];
    if (["regime", "equivalence"].some((mot) => normalise.includes(mot))) return [candidate, "categorie", "classification", "convention"];
    if (["salaire", "paie"].some((mot) => normalise.includes(mot))) return [candidate, "remuneration", "montant mensuel"];
    return [candidate];
  });
  const index = headers.findIndex((header) => candidatsEtendus.some((candidate) => normaliser(header).includes(candidate)));
  return index >= 0 ? row[index]?.trim() ?? "" : "";
}

function compterHorairesDansTexte(text: string) {
  const plages = text.match(/\b\d{4}[-/]\d{2}[-/]\d{2}\b[\s\S]{0,100}?\b\d{1,2}[:h]\d{2}\b[\s\-–—aà]{1,12}\d{1,2}[:h]\d{2}\b/gi);
  if (plages?.length) return plages.length;
  const dates = text.match(/\b\d{4}[-/]\d{2}[-/]\d{2}\b/g)?.length ?? 0;
  const heures = text.match(/\b\d{1,2}[:h]\d{2}\b/gi)?.length ?? 0;
  return dates > 0 && heures >= dates * 2 ? Math.floor(heures / 2) : 0;
}

function normaliserHeureImport(value: string) {
  const match = value.match(/\b(\d{1,2})(?:\s*[:h]\s*(\d{2}))?\b/i);
  if (!match) return "";
  const heures = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  return heures >= 0 && heures <= 23 && minutes >= 0 && minutes <= 59 ? `${String(heures).padStart(2, "0")}:${String(minutes).padStart(2, "0")}` : "";
}

function normaliserDateImport(value: string) {
  const texte = value.trim();
  const iso = texte.match(/\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const europe = texte.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/);
  if (europe) return `${europe[3]}-${europe[2].padStart(2, "0")}-${europe[1].padStart(2, "0")}`;
  return "";
}

function extrairePlanningsDepuisTable(headers: string[], rows: PreviewRow[]): PlanningCreationInput[] {
  const agentIndex = trouverColonneImport(headers, "agent");
  const dateIndex = trouverColonneImport(headers, "date");
  const debutIndex = trouverColonneImport(headers, "debut");
  const finIndex = trouverColonneImport(headers, "fin");
  if (agentIndex < 0 || dateIndex < 0 || debutIndex < 0 || finIndex < 0) return [];
  return rows.flatMap((row) => {
    const agentNomComplet = row[agentIndex]?.trim() ?? "";
    const date = normaliserDateImport(row[dateIndex] ?? "");
    const heureDebut = normaliserHeureImport(row[debutIndex] ?? "");
    const heureFin = normaliserHeureImport(row[finIndex] ?? "");
    return agentNomComplet && date && heureDebut && heureFin ? [{ agentNomComplet, date, heureDebut, heureFin }] : [];
  });
}

function extrairePlanningsDepuisTexte(text: string): PlanningCreationInput[] {
  const lignes = text.replace(/\r/g, "").split("\n").map((ligne) => ligne.trim()).filter(Boolean);
  const result: PlanningCreationInput[] = [];
  const jours = "lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche";
  for (const ligne of lignes) {
    const dateMatch = ligne.match(/\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b|\b\d{1,2}[/.]\d{1,2}[/.]\d{4}\b/);
    if (!dateMatch) continue;
    const apresDate = ligne.slice((dateMatch.index ?? 0) + dateMatch[0].length);
    const heures = Array.from(apresDate.matchAll(/\b\d{1,2}(?:\s*[:h]\s*\d{2})?\b/gi));
    if (heures.length < 2) continue;
    const agentNomComplet = ligne.slice(0, dateMatch.index).replace(new RegExp(`(?:^|\\s)(?:${jours})(?=\\s|$)`, "i"), " ").trim();
    const date = normaliserDateImport(dateMatch[0]);
    const heureDebut = normaliserHeureImport(heures[0][0]);
    const heureFin = normaliserHeureImport(heures[1][0]);
    if (agentNomComplet && date && heureDebut && heureFin) result.push({ agentNomComplet, date, heureDebut, heureFin });
  }
  return result;
}

function extrairePlanningsDepuisTexteRobuste(text: string): PlanningCreationInput[] {
  const lignes = text.replace(/\r/g, "").split("\n").map((ligne) => ligne.replace(/\u00a0/g, " ").trim()).filter(Boolean);
  const debut = lignes.findIndex((ligne, index) => {
    const suite = lignes.slice(index, index + 5).map(normaliser).join(" ");
    return /^agent\s+jour\s+date\s+heure de debut\s+heure de fin$/.test(suite);
  });
  if (debut < 0) return extrairePlanningsDepuisTexte(text);
  const result: PlanningCreationInput[] = [];
  const valeurs = lignes.slice(debut + 5);
  for (let index = 0; index + 5 <= valeurs.length; index += 5) {
    if (normaliser(valeurs[index] ?? "") === "agent") continue;
    const agentNomComplet = valeurs[index]?.trim() ?? "";
    const date = normaliserDateImport(valeurs[index + 2] ?? "");
    const heureDebut = normaliserHeureImport(valeurs[index + 3] ?? "");
    const heureFin = normaliserHeureImport(valeurs[index + 4] ?? "");
    if (agentNomComplet && date && heureDebut && heureFin) result.push({ agentNomComplet, date, heureDebut, heureFin });
  }
  return result.length > 0 ? result : extrairePlanningsDepuisTexte(text);
}

function extraireAgentsDepuisTexte(text: string): { headers: string[]; rows: PreviewRow[]; agents: AgentCreationInput[] } {
  const headers = ["Entreprise", "Agent", "Matricule", "Poste / rôle", "Régime", "Durée hebdomadaire", "Salaire mensuel", "Statut"];
  const agents: AgentCreationInput[] = [];
  const rows: PreviewRow[] = [];
  const statusPattern = /\b(actif|inactif)\b/gi;
  const matches = Array.from(text.matchAll(statusPattern));

  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index];
    const previousEnd = index === 0 ? 0 : (matches[index - 1].index ?? 0) + (matches[index - 1][0]?.length ?? 0);
    let block = text.slice(previousEnd, match.index ?? text.length).replace(/\s+/g, " ").trim();
    const statutIndex = block.toLowerCase().lastIndexOf("statut");
    if (index === 0 && statutIndex >= 0) block = block.slice(statutIndex + "statut".length).trim();

    const matriculeMatch = block.match(/\b(\d{3,8})\b/);
    if (!matriculeMatch || matriculeMatch.index === undefined) continue;
    const afterMatricule = block.slice(matriculeMatch.index + matriculeMatch[0].length).trim();
    const dureeMatch = afterMatricule.match(/\b((?:2[0-9]|3[0-9]|4[0-9]|5[0-9]|60)(?:[.,]\d+)?)\s*(?:h|heures?|hrs?|h\/semaine)?\b/i);
    if (!dureeMatch || dureeMatch.index === undefined) continue;

    const nom = block.slice(0, matriculeMatch.index).trim();
    if (!nom || /^(entreprise|agent|nom complet|matricule|planning)$/i.test(nom)) continue;
    const roleRegime = afterMatricule.slice(0, dureeMatch.index).trim();
    const regimeMatch = roleRegime.match(/\b((?:standard|[ée]quivalence|equivalence)\b.*)$/i);
    const poste = (regimeMatch ? roleRegime.slice(0, regimeMatch.index).trim() : roleRegime) || "Administratif";
    const regime = (regimeMatch?.[1] ?? "Standard").trim();
    const afterDuree = afterMatricule.slice(dureeMatch.index + dureeMatch[0].length);
    const salaireMatch = afterDuree.match(/\b([\d\s.,]+)\s*(?:fcfa|f\s*cfa|xof)\b/i);
    const salaire = salaireMatch ? Number(salaireMatch[1].replace(/\s/g, "").replace(/\./g, "").replace(",", ".")) : null;
    const duree = Number(dureeMatch[1].replace(",", "."));
    const statut = normaliser(match[0]) === "inactif" ? "Inactif" : "Actif";
    const agent: AgentCreationInput = {
      nomComplet: nom,
      matricule: matriculeMatch[1],
      poste,
      libelleRegime: regime,
      dureeReferenceSemaine: Number.isFinite(duree) && duree >= 20 && duree <= 60 ? duree : 40,
      salaireBaseMensuel: Number.isFinite(salaire) && (salaire ?? 0) > 0 ? salaire : null,
      primes: [],
      inclureHeuresSupDansPaie: null,
      statut,
      joursTravail: [...joursOuvres],
    };
    agents.push(agent);
    rows.push(["", agent.nomComplet, agent.matricule, agent.poste, agent.libelleRegime, `${agent.dureeReferenceSemaine} h`, salaireMatch?.[0]?.trim() ?? "", agent.statut]);
  }
  return { headers, rows, agents };
}

function analyserDonnees(fileName: string, format: string, headers: string[], rows: PreviewRow[], fullText: string, horairesOverride?: number, plannings: PlanningCreationInput[] = []): ImportPreview {
  const entrepriseIndex = headers.findIndex((header) => /entreprise|societe|société|employeur/i.test(normaliser(header)));
  const companyFromCell = entrepriseIndex >= 0 ? rows.map((row) => row[entrepriseIndex]).find(Boolean) : "";
  const companyFromText = fullText.match(/(?:entreprise|société|societe|employeur)\s*[:=-]\s*([^\n;|]+)/i)?.[1]?.trim() ?? "";
  const companyFromTitle = fullText.match(/^\s*\d+\s+(.+?)\s+Entreprise\b/i)?.[1]?.trim()
    ?? fullText.match(/Export de\s+(.+?)(?:\s+Entreprise|\n|$)/i)?.[1]?.trim()
    ?? "";
  const entreprise = companyFromCell || companyFromText || companyFromTitle || "";
  const agentIndex = headers.findIndex((header) => /nom.?complet|agent|employe|employé|personnel/i.test(normaliser(header)));
  const hasMatriculeHeader = headers.some((header) => /matricule|identifiant|immatriculation|id\b/i.test(normaliser(header)));
  const dictionnaireAgentIndex = hasMatriculeHeader ? trouverColonneImport(headers, "agent") : -1;
  const flexibleAgentIndex = dictionnaireAgentIndex >= 0 ? dictionnaireAgentIndex : agentIndex >= 0 ? agentIndex : headers.findIndex((header) => hasMatriculeHeader && /^(nom|identite|identite complete|personnel|collaborateur|salarie)$/i.test(normaliser(header)));
  const agentsFromRows = rows.reduce<AgentCreationInput[]>((result, row, index) => {
      const nom = flexibleAgentIndex >= 0 ? row[flexibleAgentIndex]?.trim() : "";
      if (!nom || /^(nom|agent|personnel)$/i.test(nom)) return result;
      const dureeText = valeurDansLigne(headers, row, ["duree", "durée", "semaine", "heures hebdo"]);
      const duree = Number((dureeText.match(/[0-9]+(?:[.,][0-9]+)?/)?.[0] ?? "40").replace(",", "."));
      const poste = valeurDansLigne(headers, row, ["poste", "role", "rôle", "fonction"]) || "Administratif";
      const regime = valeurDansLigne(headers, row, ["regime", "régime", "equivalence", "équivalence"]) || "Standard";
      const matricule = valeurDansLigne(headers, row, ["matricule", "identifiant", "id"]) || `IMP-${index + 1}`;
      const salaireText = valeurDansLigne(headers, row, ["salaire", "paie"]);
      const salaire = Number(salaireText.replace(/[^0-9.,]/g, "").replace(",", "."));
      result.push({
        nomComplet: nom,
        matricule,
        poste,
        libelleRegime: regime,
        dureeReferenceSemaine: Number.isFinite(duree) && duree >= 20 && duree <= 60 ? duree : 40,
        salaireBaseMensuel: Number.isFinite(salaire) && salaire > 0 ? salaire : null,
        primes: [],
        inclureHeuresSupDansPaie: null,
        statut: /inactif|inactif|absent/i.test(row.join(" ")) ? "Inactif" : "Actif",
        joursTravail: [...joursOuvres],
      });
      return result;
    }, []);
  const fallback = agentsFromRows.length === 0 ? extraireAgentsDepuisTexte(fullText) : { headers, rows: [], agents: [] };
  const agents = agentsFromRows.length > 0 ? agentsFromRows : fallback.agents;
  const affichageHeaders = agentsFromRows.length > 0 ? headers : fallback.headers;
  const affichageRows = agentsFromRows.length > 0 ? rows : fallback.rows;
  const roles = Array.from(new Set(agents.map((agent) => agent.poste).filter(Boolean)));
  const horairesComplets = plannings.length > 0 ? plannings.length : horairesOverride ?? compterHorairesDansTexte(fullText);
  const horairesDetectes = rows.filter((row) => /\d{1,2}\s*[:h]\s*\d{2}/.test(row.join(" ")) || /horaire|planning|créneau|creneau/i.test(row.join(" "))).length;
  const reglesIgnorees = /majoration|taux|règle|regle|12\s*%|35\s*%|50\s*%|100\s*%/i.test(fullText) ? ["Règles ou taux détectés : ils sont affichés à titre informatif et ne seront pas importés."] : [];
  return { fileName, format, headers: affichageHeaders, rows: affichageRows, entreprise, agents, plannings, roles, horairesDetectes: Math.max(horairesDetectes, horairesComplets), reglesIgnorees };
}

async function lireFichier(file: File): Promise<ImportPreview> {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const buffer = await file.arrayBuffer();
  if (extension === "xlsx" || extension === "xls") {
    const workbook = XLSX.read(buffer, { type: "array" });
    const feuilles = workbook.SheetNames.map((sheetName) => {
      const sheet = workbook.Sheets[sheetName];
      const rawRows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" }) as unknown[][];
      return { sheetName, rawRows, table: convertirTableau(rawRows), agents: extraireSectionFeuille(rawRows, "agents"), planning: extraireSectionFeuille(rawRows, "planning") };
    });
    const premiereFeuille = feuilles[0];
    const feuilleAgents = feuilles.find((feuille) => feuille.agents.data.length > 0) ?? premiereFeuille;
    const tousLesTextes = feuilles.map((feuille) => `${feuille.sheetName}\n${feuille.rawRows.map((row) => row.map((cell) => String(cell ?? "")).join(" | ")).join("\n")}`).join("\n");
    const texteAnalyse = tousLesTextes;
    const planningRows = feuilles.flatMap((feuille) => extrairePlanningsDepuisTable(feuille.planning.headers, feuille.planning.data));
    const planningCount = planningRows.length || feuilles.reduce((total, feuille) => total + feuille.planning.data.length, 0);
    return analyserDonnees(file.name, "Excel", feuilleAgents?.agents.headers ?? premiereFeuille.table.headers, feuilleAgents?.agents.data ?? premiereFeuille.table.data, texteAnalyse, planningCount || undefined, planningRows);
  }
  if (extension === "xml") {
    const text = new TextDecoder().decode(buffer);
    const table = convertirXml(text);
    return analyserDonnees(file.name, "XML", table.headers, table.data, text, undefined, extrairePlanningsDepuisTexte(text));
  }
  if (extension === "docx") {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    const table = convertirTexteRobuste(result.value);
    return analyserDonnees(file.name, "Word", table.headers, table.data, result.value, undefined, extrairePlanningsDepuisTexteRobuste(result.value));
  }
  if (extension === "pdf") {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    // PDF.js ne définit pas toujours le worker automatiquement dans Next.js.
    // Cette URL permet au navigateur de charger le worker correspondant à la
    // version installée, sans afficher l'erreur « workerSrc ».
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
    const document = await pdfjs.getDocument({ data: new Uint8Array(buffer), useWorkerFetch: false }).promise;
    let text = "";
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const lines: Array<{ y: number; items: Array<{ x: number; value: string }> }> = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const transform = "transform" in item ? item.transform : undefined;
        const x = Number(transform?.[4] ?? 0);
        const y = Number(transform?.[5] ?? 0);
        let line = lines.find((candidate) => Math.abs(candidate.y - y) <= 2);
        if (!line) {
          line = { y, items: [] };
          lines.push(line);
        }
        line.items.push({ x, value: item.str.trim() });
      }
      lines.sort((left, right) => right.y - left.y);
      text += `${lines.map((line) => line.items.sort((left, right) => left.x - right.x).map((item) => item.value).join(" ")).join("\n")}\n`;
    }
    const table = convertirTexteRobuste(text);
    return analyserDonnees(file.name, "PDF", table.headers, table.data, text, undefined, extrairePlanningsDepuisTexteRobuste(text));
  }
  throw new Error("Format non pris en charge. Utilisez XML, Excel, Word ou PDF.");
}

export default function ImportExportPage() {
  const { entrepriseSelectionnee, agentsEntreprise, ajouterEntreprise, rafraichirEntreprises, notifier } = useDonnees();
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [analysisMessage, setAnalysisMessage] = useState("");
  const [showFormatGuide, setShowFormatGuide] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [nomEntrepriseImport, setNomEntrepriseImport] = useState("");
  const [isCreationModalOpen, setIsCreationModalOpen] = useState(false);

  const valeursInitialesEntreprise = useMemo(() => {
    if (!preview) return undefined;
    return {
      entreprise: {
        nom: nomEntrepriseImport,
        secteur: "Importé",
        adresse: "",
        telephone: "",
        email: "",
      },
      postes: preview.roles,
      agents: preview.agents,
      plannings: preview.plannings,
    };
  }, [nomEntrepriseImport, preview]);

  const exportRows = useMemo<ExcelCell[][]>(() => [
    ["Entreprise", "Agent", "Matricule", "Poste / rôle", "Régime", "Durée hebdomadaire", "Statut"],
    ...agentsEntreprise.map((agent) => [entrepriseSelectionnee?.nom ?? "", agent.nomComplet, agent.matricule, agent.poste, agent.libelleRegime, agent.dureeReferenceSemaine, agent.statut]),
  ], [agentsEntreprise, entrepriseSelectionnee]);

  const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    // Le fichier source est envoyé avant la validation : il n'appartient donc pas encore à l'entreprise sélectionnée.
    void envoyerFichierVersNeon(file, { fileName: file.name, category: "imports" }).catch((uploadError) => {
      setError(uploadError instanceof Error ? `Le fichier a été lu, mais son envoi vers le stockage a échoué : ${uploadError.message}` : "Le fichier a été lu, mais son envoi vers le stockage a échoué.");
    });
    void sauvegarderFichierImporteLocalement(file);
    setIsReading(true);
    setAnalysisMessage("Analyse du document en cours… L’application lit les données et prépare leur vérification.");
    setError("");
    setMessage("");
    try {
      const donneesLues = await lireFichier(file);
      setPreview(donneesLues);
      setNomEntrepriseImport(donneesLues.entreprise || "");
      setMessage("Fichier lu. Vérifiez les données avant toute création.");
    } catch (readError) {
      setError(readError instanceof Error ? readError.message : "Le fichier n’a pas pu être lu.");
      setPreview(null);
    } finally {
      setIsReading(false);
      setAnalysisMessage("");
    }
  };

  const enregistrerHistorique = (fileName: string, size: number, fichier?: Blob) => {
    void enregistrerExportHistorique({ fileName, exportType: "import-export", periodLabel: entrepriseSelectionnee?.nom ?? "Import / Export", fileSizeBytes: size, fichier, entrepriseId: entrepriseSelectionnee?.id });
  };

  const exporterXml = () => {
    const rows = agentsEntreprise.map((agent) => `  <agent><nom>${echapperXml(agent.nomComplet)}</nom><matricule>${echapperXml(agent.matricule)}</matricule><poste>${echapperXml(agent.poste)}</poste><regime>${echapperXml(agent.libelleRegime)}</regime><duree>${agent.dureeReferenceSemaine}</duree><statut>${agent.statut}</statut></agent>`).join("\n");
    const content = `<?xml version="1.0" encoding="UTF-8"?>\n<entreprise nom="${echapperXml(entrepriseSelectionnee?.nom ?? "")}">\n${rows}\n</entreprise>`;
    const fileName = `${entrepriseSelectionnee?.nom ?? "entreprise"}-export.xml`;
    const blob = new Blob([content], { type: "application/xml;charset=utf-8" });
    enregistrerHistorique(fileName, telechargerBlob(blob, fileName), blob);
  };

  const exporterWord = async () => {
    const { Document, Packer, Paragraph, Table, TableCell, TableRow } = await import("docx");
    const table = new Table({ rows: exportRows.map((row) => new TableRow({ children: row.map((cell) => new TableCell({ children: [new Paragraph(String(cell ?? ""))] })) })) });
    const document = new Document({ sections: [{ children: [new Paragraph(`Export de ${entrepriseSelectionnee?.nom ?? "l’entreprise"}`), table] }] });
    const fileName = `${entrepriseSelectionnee?.nom ?? "entreprise"}-export.docx`;
    const blob = await Packer.toBlob(document);
    enregistrerHistorique(fileName, telechargerBlob(blob, fileName), blob);
  };

  const exporterPdf = async () => {
    const { jsPDF } = await import("jspdf");
    const document = new jsPDF({ orientation: "landscape" });
    document.setFontSize(14);
    document.text(`Export de ${entrepriseSelectionnee?.nom ?? "l’entreprise"}`, 14, 16);
    document.setFontSize(8);
    let y = 26;
    exportRows.forEach((row, rowIndex) => {
      document.text(row.map((cell) => String(cell ?? "")).join(" | ").slice(0, 180), 14, y);
      y += 6;
      if (y > 195 && rowIndex < exportRows.length - 1) { document.addPage(); y = 16; }
    });
    const fileName = `${entrepriseSelectionnee?.nom ?? "entreprise"}-export.pdf`;
    const blob = document.output("blob");
    enregistrerHistorique(fileName, telechargerBlob(blob, fileName), blob);
  };

  const exporterExcel = () => {
    const fileName = `${entrepriseSelectionnee?.nom ?? "entreprise"}-export.xlsx`;
    const size = telechargerExcel(fileName, exportRows, "Agents");
    enregistrerHistorique(fileName, size);
  };

  const exporterModeleImport = () => {
    const workbook = XLSX.utils.book_new();
    const agentsSheet = XLSX.utils.aoa_to_sheet([
      ["Entreprise", "Agent / nom complet", "Matricule", "Poste / fonction", "Régime / catégorie", "Durée hebdomadaire", "Salaire mensuel", "Statut"],
      ["Pharmacie Centrale", "Dupont Jean", "4021", "Vendeur", "Équivalence Vente", "46 h", "180000 FCFA", "Actif"],
    ]);
    const planningSheet = XLSX.utils.aoa_to_sheet([
      ["Agent", "Jour", "Date", "Heure de début", "Heure de fin"],
      ["Dupont Jean", "Lundi", "2026-07-27", "08:00", "17:30"],
    ]);
    XLSX.utils.book_append_sheet(workbook, agentsSheet, "Agents");
    XLSX.utils.book_append_sheet(workbook, planningSheet, "Planning");
    const content = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const fileName = "modele-import-entreprise-planning.xlsx";
    const size = telechargerBlob(new Blob([content], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), fileName);
    enregistrerHistorique(fileName, size);
    notifier("Modèle Excel d’import téléchargé.", "success");
  };

  const exporterModeleImportComplet = () => {
    const workbook = XLSX.utils.book_new();
    const lignesLibres = (largeur: number) => Array.from({ length: 100 }, () => Array.from({ length: largeur }, () => ""));
    const agentsHeaders = ["Entreprise", "Agent / nom complet", "Matricule", "Poste / fonction", "Régime / catégorie", "Durée hebdomadaire", "Salaire mensuel", "Statut"];
    const planningHeaders = ["Agent", "Jour", "Date", "Heure de début", "Heure de fin"];
    const agentsSheet = XLSX.utils.aoa_to_sheet([agentsHeaders, ...lignesLibres(agentsHeaders.length)]);
    const planningSheet = XLSX.utils.aoa_to_sheet([planningHeaders, ...lignesLibres(planningHeaders.length)]);
    const styliserFeuille = (sheet: XLSX.WorkSheet, largeurColonnes: number[]) => {
      sheet["!cols"] = largeurColonnes.map((wch) => ({ wch }));
      sheet["!autofilter"] = { ref: `A1:${String.fromCharCode(64 + largeurColonnes.length)}101` };
      sheet["!freeze"] = { xSplit: 0, ySplit: 1 };
      for (let column = 0; column < largeurColonnes.length; column += 1) {
        const cell = XLSX.utils.encode_cell({ r: 0, c: column });
        if (sheet[cell]) sheet[cell].s = { fill: { fgColor: { rgb: "1C6943" } }, font: { bold: true, color: { rgb: "FFFFFF" } }, alignment: { horizontal: "center", vertical: "center", wrapText: true } };
      }
    };
    styliserFeuille(agentsSheet, [24, 28, 16, 24, 26, 22, 20, 14]);
    styliserFeuille(planningSheet, [28, 14, 16, 20, 18]);
    XLSX.utils.book_append_sheet(workbook, agentsSheet, "Agents");
    XLSX.utils.book_append_sheet(workbook, planningSheet, "Planning");
    const fileName = "modele-import-entreprise-planning.xlsx";
    const content = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const size = telechargerBlob(new Blob([content], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), fileName);
    enregistrerHistorique(fileName, size);
    notifier("Modèle Excel téléchargé avec les feuilles Agents et Planning.", "success");
  };

  const ouvrirCreationDepuisImport = () => {
    if (!preview || preview.agents.length === 0) return;
    const nomEntreprise = nomEntrepriseImport.trim();
    if (!nomEntreprise) {
      setError("Saisissez le nom de l’entreprise avant de créer les données importées.");
      return;
    }
    setError("");
    setIsCreationModalOpen(true);
  };

  const finaliserCreationDepuisImport = async (
    entreprise: Omit<Entreprise, "id">,
    agents: AgentCreationInput[],
    plannings: PlanningCreationInput[] = [],
  ) => {
    setIsCreating(true);
    try {
      const created = await ajouterEntreprise(entreprise, agents, plannings);
      if (!created) throw new Error("L’entreprise n’a pas pu être créée. Vérifiez vos droits et réessayez.");
      await rafraichirEntreprises();
      notifier(`Entreprise « ${entreprise.nom} » créée avec ${agents.length} agent${agents.length > 1 ? "s" : ""}.`, "success");
      setMessage("Entreprise créée après validation. Les règles de calcul n’ont pas été modifiées.");
      setIsCreationModalOpen(false);
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-7 p-6 md:p-8">
      <header className="border-b border-gray-200/60 pb-6">
        <div className="flex items-center gap-3 text-[#264387]"><ArrowDownToLine className="h-7 w-7 text-[#1c6943]" /><h1 className="text-2xl font-bold tracking-tight">Import / Export</h1></div>
        <p className="mt-1 text-sm font-medium text-gray-600">Importez des données vérifiables ou exportez les informations de l’entreprise dans le format souhaité.</p>
      </header>

      {(message || error) && <div className={`rounded-2xl border px-5 py-4 text-sm font-medium ${error ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-[#1c6943]"}`}>{error || message}</div>}
      {isReading && <div role="status" aria-live="polite" className="flex items-center gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-5 py-4 text-sm font-semibold text-[#264387]"><Loader2 className="h-5 w-5 shrink-0 animate-spin" />{analysisMessage}</div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-[28px] border border-gray-100 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-4"><div className="rounded-2xl bg-blue-50 p-3 text-[#264387]"><ArrowDownToLine className="h-6 w-6" /></div><div><h2 className="font-semibold text-gray-900">Importer un fichier</h2><p className="mt-1 text-sm leading-6 text-gray-600">Formats acceptés : XML, Excel, Word et PDF. Le fichier est d’abord analysé et présenté pour vérification.</p></div></div>
          <label className={`mt-6 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-blue-200 bg-blue-50/40 px-5 py-8 text-center transition ${isReading ? "cursor-wait opacity-70" : "cursor-pointer hover:border-[#264387] hover:bg-blue-50"}`}><UploadCloud className="h-8 w-8 text-[#264387]" /><span className="text-sm font-semibold text-[#264387]">Choisir un fichier à analyser</span><span className="text-xs text-gray-500">Aucune donnée n’est appliquée automatiquement</span><input type="file" accept=".xml,.xlsx,.xls,.docx,.pdf" onChange={handleImport} disabled={isReading} className="hidden" /></label>
          <button type="button" onClick={() => setShowFormatGuide(true)} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-blue-200 px-4 py-2 text-sm font-semibold text-[#264387] transition hover:bg-blue-50"><Info className="h-4 w-4" />Voir le format attendu</button>
        </section>

        <section className="rounded-[28px] border border-gray-100 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-4"><div className="rounded-2xl bg-emerald-50 p-3 text-[#1c6943]"><ArrowUpFromLine className="h-6 w-6" /></div><div><h2 className="font-semibold text-gray-900">Exporter les données</h2><p className="mt-1 text-sm leading-6 text-gray-600">Export de l’entreprise sélectionnée et de ses agents. Les règles de calcul ne sont jamais exportées comme configuration modifiable.</p></div></div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={exporterExcel} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1c6943] px-4 py-3 text-sm font-semibold text-white hover:bg-[#155435]"><FileSpreadsheet className="h-4 w-4" />Exporter Excel</button>
            <button type="button" onClick={exporterXml} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-gray-200 px-4 py-3 text-sm font-semibold text-[#264387] hover:bg-gray-50"><FileCode2 className="h-4 w-4" />Exporter XML</button>
            <button type="button" onClick={() => void exporterWord()} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-gray-200 px-4 py-3 text-sm font-semibold text-[#264387] hover:bg-gray-50"><FileText className="h-4 w-4" />Exporter Word</button>
            <button type="button" onClick={() => void exporterPdf()} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-gray-200 px-4 py-3 text-sm font-semibold text-[#264387] hover:bg-gray-50"><FileText className="h-4 w-4" />Exporter PDF</button>
          </div>
          <p className="mt-4 text-xs text-gray-500">Entreprise sélectionnée : <span className="font-semibold text-gray-700">{entrepriseSelectionnee?.nom ?? "Aucune"}</span></p>
        </section>
      </div>

      {preview && <section className="overflow-hidden rounded-[28px] border border-gray-100 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-gray-100 px-6 py-5 md:flex-row md:items-center md:justify-between"><div><h2 className="font-semibold text-gray-900">Vérification : {preview.fileName}</h2><p className="mt-1 text-xs text-gray-500">{preview.format} · {preview.rows.length} ligne{preview.rows.length > 1 ? "s" : ""} détectée{preview.rows.length > 1 ? "s" : ""}</p></div><CheckCircle2 className="h-5 w-5 text-[#1c6943]" /></div>
        <div className="grid gap-4 border-b border-gray-100 bg-gray-50/60 p-6 sm:grid-cols-2 lg:grid-cols-4"><label className="sm:col-span-2"><span className="text-xs font-semibold uppercase text-gray-400">Nom de l’entreprise</span><input value={nomEntrepriseImport} onChange={(event) => setNomEntrepriseImport(event.target.value)} placeholder="Saisir le nom de l’entreprise" className="mt-1 w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-900 outline-none focus:border-[#264387] focus:ring-2 focus:ring-[#264387]/20" /></label><div><p className="text-xs font-semibold uppercase text-gray-400">Agents détectés</p><p className="mt-1 font-semibold text-gray-900">{preview.agents.length}</p></div><div><p className="text-xs font-semibold uppercase text-gray-400">Rôles détectés</p><p className="mt-1 font-semibold text-gray-900">{preview.roles.length ? preview.roles.join(", ") : "Aucun"}</p></div><div><p className="text-xs font-semibold uppercase text-gray-400">Horaires détectés</p><p className="mt-1 font-semibold text-gray-900">{preview.horairesDetectes}</p></div></div>
        {preview.reglesIgnorees.map((warning) => <p key={warning} className="mx-6 mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{warning}</p>)}
         {preview.plannings.length > 0 && <p className="mx-6 mt-5 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-[#264387]">{preview.plannings.length} créneau{preview.plannings.length > 1 ? "x" : ""} de planning seront associés automatiquement aux agents détectés.</p>}
        <div className="overflow-x-auto p-6"><table className="w-full min-w-[720px] border-collapse text-left text-sm"><thead><tr className="bg-gray-50 text-xs font-bold uppercase text-gray-500">{preview.headers.map((header, index) => <th key={`${header}-${index}`} className="border border-gray-200 px-3 py-3">{header}</th>)}</tr></thead><tbody>{preview.rows.slice(0, 50).map((row, rowIndex) => <tr key={rowIndex} className="border-b border-gray-100">{preview.headers.map((_, columnIndex) => <td key={columnIndex} className="border-x border-gray-100 px-3 py-2 text-gray-700">{row[columnIndex] ?? ""}</td>)}</tr>)}</tbody></table>{preview.rows.length > 50 && <p className="mt-3 text-xs text-gray-500">Aperçu limité aux 50 premières lignes. Toutes les lignes ont été lues.</p>}</div>
         <div className="flex flex-col gap-3 border-t border-gray-100 px-6 py-5 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-gray-500">La création ne modifie aucune règle de calcul ni règle de majoration.</p><button type="button" disabled={preview.agents.length === 0 || isCreating || !nomEntrepriseImport.trim()} onClick={ouvrirCreationDepuisImport} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1c6943] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-gray-300">{isCreating && <Loader2 className="h-4 w-4 animate-spin" />}Vérifier et créer l’entreprise</button></div>
      </section>}

      <ModalNouvelleEntreprise
        isOpen={isCreationModalOpen}
        onClose={() => setIsCreationModalOpen(false)}
        initialValues={valeursInitialesEntreprise}
        onSave={finaliserCreationDepuisImport}
      />

      {showFormatGuide && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" role="dialog" aria-modal="true" aria-labelledby="format-guide-title">
        <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-[28px] bg-white shadow-2xl">
          <div className="sticky top-0 flex items-center justify-between border-b border-gray-100 bg-white px-6 py-5">
            <div><h2 id="format-guide-title" className="text-xl font-bold text-[#264387]">Format attendu des fichiers</h2><p className="mt-1 text-sm text-gray-600">Les intitulés peuvent varier, mais chaque donnée doit rester dans sa colonne.</p></div>
            <button type="button" onClick={() => setShowFormatGuide(false)} aria-label="Fermer" className="rounded-full p-2 text-gray-500 hover:bg-gray-100"><X className="h-5 w-5" /></button>
          </div>
          <div className="space-y-6 p-6 text-sm text-gray-700">
            <button type="button" onClick={exporterModeleImportComplet} className="inline-flex items-center gap-2 rounded-xl bg-[#1c6943] px-4 py-2.5 font-semibold text-white transition hover:bg-[#155435]"><FileSpreadsheet className="h-4 w-4" />Exporter le modèle Excel</button>
            <section><h3 className="font-bold text-gray-900">1. Tableau des agents — Excel, Word ou PDF</h3><p className="mt-1">Une ligne d’en-têtes, puis une ligne par agent. Ne fusionnez pas les cellules.</p><div className="mt-3 overflow-x-auto rounded-2xl border border-gray-200"><table className="min-w-[760px] w-full border-collapse text-left"><thead className="bg-gray-50 text-xs uppercase text-gray-500"><tr>{["Entreprise", "Agent / nom complet", "Matricule", "Poste / fonction", "Régime / catégorie", "Durée hebdomadaire", "Salaire mensuel", "Statut"].map((header) => <th key={header} className="border-b border-gray-200 px-3 py-3">{header}</th>)}</tr></thead><tbody><tr><td className="border-b px-3 py-3">Pharmacie Centrale</td><td className="border-b px-3 py-3">Dupont Jean</td><td className="border-b px-3 py-3">4021</td><td className="border-b px-3 py-3">Vendeur</td><td className="border-b px-3 py-3">Équivalence Vente</td><td className="border-b px-3 py-3">46 h</td><td className="border-b px-3 py-3">180000 FCFA</td><td className="border-b px-3 py-3">Actif</td></tr></tbody></table></div></section>
            <section><h3 className="font-bold text-gray-900">2. Tableau des horaires — Excel, Word ou PDF</h3><p className="mt-1">Ajoutez une deuxième feuille ou un deuxième tableau séparé, nommé « Planning » si possible.</p><div className="mt-3 overflow-x-auto rounded-2xl border border-gray-200"><table className="min-w-[720px] w-full border-collapse text-left"><thead className="bg-gray-50 text-xs uppercase text-gray-500"><tr>{["Agent", "Jour", "Date", "Heure de début", "Heure de fin"].map((header) => <th key={header} className="border-b border-gray-200 px-3 py-3">{header}</th>)}</tr></thead><tbody><tr><td className="border-b px-3 py-3">Dupont Jean</td><td className="border-b px-3 py-3">Lundi</td><td className="border-b px-3 py-3">2026-07-27</td><td className="border-b px-3 py-3">08:00</td><td className="border-b px-3 py-3">17:30</td></tr></tbody></table></div></section>
            <section className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-4"><p className="font-semibold text-[#264387]">Règles importantes</p><ul className="mt-2 list-disc space-y-1 pl-5"><li>Une ligne correspond à un agent ou à un créneau.</li><li>Les heures doivent être écrites au format 08:00, 17:30 ou 8 h, 17 h 30.</li><li>Pour un PDF, le texte doit être sélectionnable ; un PDF scanné peut nécessiter une reconnaissance OCR.</li><li>Les règles de calcul et les taux de majoration ne doivent pas être inclus comme données à modifier.</li><li>Le fichier est toujours vérifié avant la création de l’entreprise et des agents.</li></ul></section>
          </div>
        </div>
      </div>}
    </div>
  );
}
