"use client";

import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { ArrowDownToLine, ArrowUpFromLine, CheckCircle2, FileCode2, FileSpreadsheet, FileText, Info, Loader2, UploadCloud, X } from "lucide-react";
import * as XLSX from "xlsx-js-style";
import { useDonnees, type AgentCreationInput, type PlanningCreationInput } from "@/contexts/DonneesContext";
import { enregistrerExportHistorique } from "@/lib/historique-exports";
import { telechargerExcel, type ExcelCell } from "@/lib/export-excel";
import { envoyerFichierVersNeon } from "@/lib/fichiers-client";
import { memoriserFichierGenere } from "@/lib/fichiers-generes";
import { enregistrerFichierDansDossierLocal, sauvegarderFichierImporteLocalement } from "@/lib/stockage-local";
import { lireClasseurExcel } from "@/lib/import-excel";
import { demarrerImport, lireHistoriqueImports, mettreAJourImport, type ImportCompanySummary, type ImportHistoryItem } from "@/lib/imports-client";
import ModalNouvelleEntreprise from "@/components/ModalNouvelleEntreprise";
import type { Entreprise } from "@/lib/donnees-mock";

type PreviewRow = string[];

interface ImportCompanyPreview {
  key: string;
  nom: string;
  secteurActivite: string;
  agents: AgentCreationInput[];
  plannings: PlanningCreationInput[];
  rows: PreviewRow[];
  roles: string[];
  horairesDetectes: number;
}

interface ImportPreview {
  fileName: string;
  format: string;
  headers: string[];
  rows: PreviewRow[];
  entreprises: ImportCompanyPreview[];
  entreprise: string;
  secteurActivite: string;
  agents: AgentCreationInput[];
  plannings: PlanningCreationInput[];
  roles: string[];
  horairesDetectes: number;
  reglesIgnorees: string[];
  validationIssues: ImportValidationIssue[];
}

interface ImportValidationIssue {
  severity: "info" | "warning" | "error";
  code: string;
  message: string;
  company?: string;
  agent?: string;
  rowNumber?: number;
}

const joursOuvres = ["lun", "mar", "mer", "jeu", "ven"] as const;

function normaliser(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

type ChampImport = "entreprise" | "secteur" | "agent" | "matricule" | "poste" | "regime" | "duree" | "salaire" | "statut" | "date" | "debut" | "fin";

const dictionnaireImport: Record<ChampImport, string[]> = {
  entreprise: ["entreprise", "societe", "raison sociale", "nom de la societe", "organisation", "company", "organization", "employeur"],
  secteur: ["secteur", "secteur activite", "secteuractivite", "secteur d activite", "secteur d'activite", "secteur_d_activite", "activite", "activite principale", "domaine", "domaine activite", "domaine d activite", "business sector", "industry", "industry sector"],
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

function cleValeur(value: string) {
  return normaliser(value).replace(/[^a-z0-9]+/g, " ").trim();
}

function ajouterProbleme(problemes: ImportValidationIssue[], probleme: ImportValidationIssue) {
  if (problemes.some((item) => item.code === probleme.code && item.company === probleme.company && item.agent === probleme.agent && item.rowNumber === probleme.rowNumber)) return;
  problemes.push(probleme);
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
  if (typeof DOMParser !== "undefined") {
    const document = new DOMParser().parseFromString(text, "application/xml");
    const erreurXml = document.getElementsByTagName("parsererror").length > 0;
    if (!erreurXml) {
      const headers = ["Entreprise", "Secteur d'activité", "Agent / nom complet", "Matricule", "Poste / fonction", "Régime / catégorie", "Durée hebdomadaire", "Salaire mensuel", "Statut"];
      const lireValeur = (node: Element, noms: string[]) => {
        const attribut = Array.from(node.attributes).find((attribute) => noms.some((nom) => normaliser(attribute.name) === normaliser(nom)));
        if (attribut?.value?.trim()) return attribut.value.trim();
        const descendant = Array.from(node.getElementsByTagName("*")).find((element) => noms.some((nom) => normaliser(element.tagName) === normaliser(nom)));
        return descendant?.textContent?.trim() ?? "";
      };
      const lignes: PreviewRow[] = [];
      const entreprisesXml = Array.from(document.getElementsByTagName("entreprise"));
      for (const entrepriseNode of entreprisesXml) {
        const nomEntreprise = lireValeur(entrepriseNode, ["nom", "nom entreprise", "raison sociale", "entreprise"]);
        const secteur = lireValeur(entrepriseNode, ["secteur", "secteur activite", "secteurActivite", "activite", "domaine"]);
        const agentsXml = Array.from(entrepriseNode.getElementsByTagName("agent"));
        for (const agentNode of agentsXml) {
          lignes.push([
            nomEntreprise,
            secteur,
            lireValeur(agentNode, ["nom", "nom complet", "agent", "employe"]),
            lireValeur(agentNode, ["matricule", "identifiant", "id"]),
            lireValeur(agentNode, ["poste", "fonction", "role", "emploi", "metier"]),
            lireValeur(agentNode, ["regime", "categorie", "equivalence", "libelle regime"]),
            lireValeur(agentNode, ["duree", "duree hebdomadaire", "heures hebdo"]),
            lireValeur(agentNode, ["salaire", "salaire mensuel", "remuneration"]),
            lireValeur(agentNode, ["statut", "etat"]),
          ]);
        }
      }
      if (lignes.length > 0) return { headers, data: lignes };
    }
  }
  const pairs = Array.from(text.matchAll(/<([A-Za-z_][\w:.-]*)[^>]*>([^<]*)<\/\1>/g))
    .map((match) => [match[1].split(":").pop() ?? match[1], match[2].trim()])
    .filter((pair) => pair[1]);
  return pairs.length > 0 ? { headers: ["Champ", "Valeur"], data: pairs } : convertirTexte(text.replace(/<[^>]+>/g, " "));
}

function convertirTexteRobuste(text: string): { headers: string[]; data: PreviewRow[] } {
  const lignes = text.replace(/\r/g, "").split("\n").map((ligne) => ligne.replace(/\u00a0/g, " ").trim()).filter(Boolean);
  const tableauAvecEntetes = convertirLignesTableauAvecEntetes(lignes);
  if (tableauAvecEntetes) return tableauAvecEntetes;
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
        const ligne = valeurs.slice(index, index + headers.length);
        const premièreCellule = normaliser(ligne[0] ?? "");
        const dernièreCellule = normaliser(ligne[headers.length - 1] ?? "");
        if (premièreCellule === "planning") break;
        // Les documents paginés répètent souvent les en-têtes au début de chaque page.
        // Ils ne doivent jamais devenir une ligne d'agent ni décaler les colonnes suivantes.
        const estEnteteRepete = premièreCellule === "entreprise"
          && ligne.some((cellule) => /agent|employe|personnel/.test(normaliser(cellule)))
          && ligne.some((cellule) => /matricule|identifiant|code/.test(normaliser(cellule)))
          && ligne.some((cellule) => /statut|status|etat/.test(normaliser(cellule)));
        if (estEnteteRepete) continue;
        const matriculePresent = ligne.some((cellule) => /^\d{3,12}$/.test(cellule.replace(/\s/g, "")));
        const statutPresent = /^(actif|inactif|active|inactive)$/.test(dernièreCellule);
        if (ligne.some(Boolean) && matriculePresent && statutPresent) data.push(ligne);
      }
      if (data.length > 0) return { headers, data };
    }
  }
  const pdfRows = convertirLignesPdfAgents(lignes);
  return pdfRows ?? convertirTexte(text);
}

function convertirLignesTableauAvecEntetes(lignes: string[]): { headers: string[]; data: PreviewRow[] } | null {
  const normalisees = lignes.map(normaliser);
  const debut = normalisees.findIndex((ligne, index) =>
    ligne === "entreprise" && normalisees.slice(index + 1, index + 15).some((valeur) => /agent|nom complet|employe|personnel|salarie/.test(valeur)),
  );
  if (debut < 0) return null;

  const entetesAttendues = [
    { nom: "Entreprise", test: (valeur: string) => valeur === "entreprise" || /raison sociale|employeur/.test(valeur) },
    { nom: "Secteur d'activité", test: (valeur: string) => /secteur|activite|domaine/.test(valeur) },
    { nom: "Agent / nom complet", test: (valeur: string) => /agent|nom complet|employe|personnel|salarie/.test(valeur) },
    { nom: "Matricule", test: (valeur: string) => /matricule|identifiant|immatriculation|code personnel/.test(valeur) },
    { nom: "Poste / fonction", test: (valeur: string) => /poste|role|fonction|emploi|metier|qualification|designation/.test(valeur) },
    { nom: "Régime / catégorie", test: (valeur: string) => /regime|categorie|equivalence|classification|convention/.test(valeur) },
    { nom: "Durée hebdomadaire", test: (valeur: string) => /duree|volume horaire|heures hebdo|temps de travail/.test(valeur) },
    { nom: "Salaire mensuel", test: (valeur: string) => /salaire|remuneration|paie|montant mensuel/.test(valeur) },
    { nom: "Statut", test: (valeur: string) => /statut|etat|status/.test(valeur) },
  ];
  const positions: number[] = [];
  let rechercheAPartirDe = debut;
  for (const entete of entetesAttendues) {
    const position = normalisees.findIndex((valeur, index) => index >= rechercheAPartirDe && index < debut + 18 && entete.test(valeur));
    if (position < 0) break;
    positions.push(position);
    rechercheAPartirDe = position + 1;
  }
  if (positions.length < 6 || positions[positions.length - 1] <= debut) return null;
  const largeur = positions.length;
  const finEntetes = positions[positions.length - 1] + 1;
  const headers = entetesAttendues.slice(0, largeur).map((entete) => entete.nom);
  const valeurs = lignes.slice(finEntetes);
  const data: PreviewRow[] = [];
  for (let index = 0; index + largeur <= valeurs.length; index += largeur) {
    const ligne = valeurs.slice(index, index + largeur).map((valeur) => valeur.trim());
    const normalisee = ligne.map(normaliser);
    if (!ligne.some(Boolean)) continue;
    if (normalisee[0] === "entreprise" || normalisee.some((valeur) => valeur === "agent" && normalisee.includes("matricule"))) continue;
    const matricule = ligne[3] ?? "";
    const statut = ligne[largeur - 1] ?? "";
    if (!/\d{3,12}/.test(matricule.replace(/\s/g, "")) || !/^(actif|inactif|active|inactive)$/i.test(statut)) continue;
    data.push(ligne);
  }
  return data.length > 0 ? { headers, data } : null;
}

function convertirLignesPdfAgents(lignes: string[]): { headers: string[]; data: PreviewRow[] } | null {
  // Certains PDF séparent les intitulés de colonnes sur plusieurs lignes ou
  // les répètent différemment à chaque page. Les lignes d'agents, elles, sont
  // suffisamment identifiables par le matricule et le statut final.
  const candidates = lignes.filter((ligne) => /\b(actif|inactif)\s*$/i.test(ligne) && /\b\d{5,8}\b/.test(ligne));
  if (candidates.length === 0) return null;
  const prefixes = candidates.map((ligne) => {
    const withoutStatus = ligne.replace(/\b(actif|inactif)\s*$/i, "").trim();
    const matricule = withoutStatus.match(/\b\d{5,8}\b/);
    return matricule ? withoutStatus.slice(0, matricule.index).trim().split(/\s+/) : [];
  }).filter((prefix) => prefix.length > 0);
  const seuilPrefixe = Math.max(2, Math.ceil(prefixes.length * 0.01));
  const frequences = new Map<string, number>();
  for (const prefix of prefixes) {
    for (let length = 1; length <= Math.min(prefix.length, 5); length += 1) {
      const cle = prefix.slice(0, length).join(" ");
      frequences.set(cle, (frequences.get(cle) ?? 0) + 1);
    }
  }
  const trouverEntreprise = (prefix: string[]) => {
    let resultat = "";
    let meilleureFrequence = 0;
    const longueurMinimum = prefix.length >= 2 ? 2 : 1;
    for (let length = longueurMinimum; length <= Math.min(prefix.length, 5); length += 1) {
      const cle = prefix.slice(0, length).join(" ");
      const frequence = frequences.get(cle) ?? 0;
      // Quand le PDF contient « entreprise + secteur + agent », le préfixe
      // avec le secteur a la même fréquence que le nom de l’entreprise.
      // On conserve alors le préfixe le plus court pour ne pas mélanger les
      // deux colonnes.
      if (frequence >= seuilPrefixe && frequence > meilleureFrequence) {
        resultat = cle;
        meilleureFrequence = frequence;
      }
    }
    if (!resultat && prefix.length > 0) {
      const premierMot = prefix[0];
      if ((frequences.get(premierMot) ?? 0) >= seuilPrefixe) resultat = premierMot;
    }
    // Pour un PDF très court, il n’y a pas assez de répétitions pour établir
    // une fréquence. Les modèles FIPA placent néanmoins le nom de l’entreprise
    // avant le secteur et le nom de l’agent : on conserve alors les deux
    // premiers mots comme meilleur repère disponible.
    if (!resultat && prefixes.length === 1 && prefix.length >= 5) resultat = prefix.slice(0, 2).join(" ");
    return resultat;
  };
  const entrepriseParLigne = prefixes.map(trouverEntreprise);
  const headers = ["Entreprise", "Secteur d'activité", "Agent / nom complet", "Matricule", "Poste / fonction", "Régime / catégorie", "Durée hebdomadaire", "Salaire mensuel", "Statut"];
  const data = candidates.flatMap((ligne, ligneIndex) => {
    const statusMatch = ligne.match(/\b(actif|inactif)\s*$/i);
    if (!statusMatch) return [];
    const status = statusMatch[1][0].toUpperCase() + statusMatch[1].slice(1).toLowerCase();
    const withoutStatus = ligne.slice(0, statusMatch.index).trim();
    const matriculeMatch = withoutStatus.match(/\b\d{5,8}\b/);
    if (!matriculeMatch || matriculeMatch.index === undefined) return [];
    const prefix = withoutStatus.slice(0, matriculeMatch.index).trim();
    const company = entrepriseParLigne[ligneIndex] ?? "";
    const restePrefixe = company && prefix.startsWith(`${company} `) ? prefix.slice(company.length).trim().split(/\s+/) : [];
    const secteur = restePrefixe.length > 1 ? restePrefixe.shift() ?? "" : "";
    const agent = restePrefixe.length > 0 ? restePrefixe.join(" ") : prefix;
    const afterMatricule = withoutStatus.slice(matriculeMatch.index + matriculeMatch[0].length).trim();
    const dureeMatch = afterMatricule.match(/\b((?:2[0-9]|3[0-9]|4[0-9]|5[0-9]|60)(?:[.,]\d+)?)\s*(?:h|heures?|hrs?)?\b/i);
    if (!dureeMatch || dureeMatch.index === undefined) return [];
    const roleRegime = afterMatricule.slice(0, dureeMatch.index).trim();
    const regimeMatch = roleRegime.match(/\b(standard|équivalence(?:\s+[A-Za-zÀ-ÿ]+)*|equivalence(?:\s+[A-Za-zÀ-ÿ]+)*)\b/i);
    const regime = regimeMatch?.[1] ?? "Standard";
    const poste = (regimeMatch ? roleRegime.slice(0, regimeMatch.index).trim() : roleRegime) || "Administratif";
    const salaire = afterMatricule.slice(dureeMatch.index + dureeMatch[0].length).match(/\b[\d\s.,]+\b/)?.[0]?.trim() ?? "";
    return [[company, secteur, agent, matriculeMatch[0], poste, regime, `${dureeMatch[1]} h`, salaire, status]];
  });
  return data.length > 0 ? { headers, data } : null;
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
  const entrepriseIndex = trouverColonneImport(headers, "entreprise");
  const dateIndex = trouverColonneImport(headers, "date");
  const debutIndex = trouverColonneImport(headers, "debut");
  const finIndex = trouverColonneImport(headers, "fin");
  if (agentIndex < 0 || dateIndex < 0 || debutIndex < 0 || finIndex < 0) return [];
  return rows.flatMap((row) => {
    const agentNomComplet = row[agentIndex]?.trim() ?? "";
    const date = normaliserDateImport(row[dateIndex] ?? "");
    const heureDebut = normaliserHeureImport(row[debutIndex] ?? "");
    const heureFin = normaliserHeureImport(row[finIndex] ?? "");
    const entrepriseNom = entrepriseIndex >= 0 ? row[entrepriseIndex]?.trim() ?? "" : "";
    return agentNomComplet && date && heureDebut && heureFin
      ? [{ agentNomComplet, date, heureDebut, heureFin, ...(entrepriseNom ? { entrepriseNom } : {}) }]
      : [];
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

async function analyserDonnees(fileName: string, format: string, headers: string[], rows: PreviewRow[], fullText: string, horairesOverride?: number, plannings: PlanningCreationInput[] = [], onProgress: ImportProgressCallback = () => undefined): Promise<ImportPreview> {
  const entrepriseIndex = headers.findIndex((header) => /entreprise|societe|société|employeur/i.test(normaliser(header)));
  const companyFromCell = entrepriseIndex >= 0 ? rows.map((row) => row[entrepriseIndex]).find(Boolean) : "";
  const companyFromText = fullText.match(/(?:entreprise|société|societe|employeur)\s*[:=-]\s*([^\n;|]+)/i)?.[1]?.trim() ?? "";
  const companyFromTitle = fullText.match(/^\s*\d+\s+(.+?)\s+Entreprise\b/i)?.[1]?.trim()
    ?? fullText.match(/Export de\s+(.+?)(?:\s+Entreprise|\n|$)/i)?.[1]?.trim()
    ?? "";
  const companyFromXml = fullText.match(/<entreprise\b[^>]*\bnom\s*=\s*["']([^"']+)["']/i)?.[1]?.trim() ?? "";
  const entreprise = companyFromCell || companyFromText || companyFromXml || companyFromTitle || "";
  const secteurIndex = trouverColonneImport(headers, "secteur");
  const secteurFromCell = secteurIndex >= 0
    ? rows.map((row) => row[secteurIndex]?.trim() ?? "").find((value) => value && !dictionnaireImport.secteur.some((alias) => normaliser(value) === normaliser(alias))) ?? ""
    : "";
  const secteurPair = rows.find((row) => row.length >= 2 && dictionnaireImport.secteur.some((alias) => scoreEnteteImport(row[0] ?? "", alias) >= 80));
  const secteurFromPair = secteurPair?.[1]?.trim() ?? "";
  const secteurFromAttribute = fullText.match(/<entreprise\b[^>]*\b(?:secteur|secteur[_-]?activite|secteurdactivite)\s*=\s*["']([^"']+)["']/i)?.[1]?.trim() ?? "";
  const secteurFromText = fullText.match(/(?:secteur|activite|activité|activitÃ©|domaine)[^\n:=-]{0,40}[:=-]\s*([^\n;|]+)/i)?.[1]?.trim() ?? "";
  const lignesPourSecteur = fullText.replace(/\r/g, "").split("\n").map((ligne) => ligne.trim()).filter(Boolean);
  const secteurLabelIndex = lignesPourSecteur.findIndex((ligne) => /^(secteur|secteur d.activite|secteur d.activitÃ©|activite|activité|domaine d.activite|domaine d.activitÃ©)$/i.test(normaliser(ligne)));
  const secteurFromLigne = secteurLabelIndex >= 0 ? (lignesPourSecteur[secteurLabelIndex + 1] ?? "") : "";
  const secteurActivite = secteurFromCell || secteurFromPair || secteurFromAttribute || secteurFromText || secteurFromLigne;
  const agentIndex = headers.findIndex((header) => /nom.?complet|agent|employe|employé|personnel/i.test(normaliser(header)));
  const hasMatriculeHeader = headers.some((header) => /matricule|identifiant|immatriculation|id\b/i.test(normaliser(header)));
  const dictionnaireAgentIndex = hasMatriculeHeader ? trouverColonneImport(headers, "agent") : -1;
  const flexibleAgentIndex = dictionnaireAgentIndex >= 0 ? dictionnaireAgentIndex : agentIndex >= 0 ? agentIndex : headers.findIndex((header) => hasMatriculeHeader && /^(nom|identite|identite complete|personnel|collaborateur|salarie)$/i.test(normaliser(header)));
  const lignesAgents: Array<{ agent: AgentCreationInput; row: PreviewRow }> = [];
  const agentsFromRows: AgentCreationInput[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const nom = flexibleAgentIndex >= 0 ? row[flexibleAgentIndex]?.trim() : "";
    if (nom && !/^(nom|agent|personnel)$/i.test(nom)) {
      const dureeText = valeurDansLigne(headers, row, ["duree", "durée", "semaine", "heures hebdo"]);
      const duree = Number((dureeText.match(/[0-9]+(?:[.,][0-9]+)?/)?.[0] ?? "40").replace(",", "."));
      const poste = valeurDansLigne(headers, row, ["poste", "role", "rôle", "fonction"]) || "Administratif";
      const regime = valeurDansLigne(headers, row, ["regime", "régime", "equivalence", "équivalence"]) || "Standard";
      const matricule = valeurDansLigne(headers, row, ["matricule", "identifiant", "id"]) || `IMP-${index + 1}`;
      const salaireText = valeurDansLigne(headers, row, ["salaire", "paie"]);
      const salaire = Number(salaireText.replace(/[^0-9.,]/g, "").replace(",", "."));
      const agent: AgentCreationInput = {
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
      };
      agentsFromRows.push(agent);
      lignesAgents.push({ agent, row });
    }
    if (index % 250 === 0) {
      onProgress(76 + Math.min(10, Math.round((index / Math.max(rows.length, 1)) * 10)), "Vérification des agents et des horaires…");
      await laisserRespirerLeNavigateur();
    }
  }
  const fallback = agentsFromRows.length === 0 ? extraireAgentsDepuisTexte(fullText) : { headers, rows: [], agents: [] };
  const affichageHeaders = agentsFromRows.length > 0 ? headers : fallback.headers;
  const affichageRows = agentsFromRows.length > 0 ? rows : fallback.rows;
  const groupes = new Map<string, ImportCompanyPreview>();
  const validationIssues: ImportValidationIssue[] = [];
  const obtenirGroupe = (nomBrut: string, secteurBrut = "") => {
    const nom = nomBrut.trim();
    const key = normaliser(nom) || "entreprise-importee";
    const existant = groupes.get(key);
    if (existant) {
      if (!existant.secteurActivite && secteurBrut.trim()) existant.secteurActivite = secteurBrut.trim();
      return existant;
    }
    const groupe: ImportCompanyPreview = {
      key,
      nom,
      secteurActivite: secteurBrut.trim() || secteurActivite,
      agents: [],
      plannings: [],
      rows: [],
      roles: [],
      horairesDetectes: 0,
    };
    groupes.set(key, groupe);
    return groupe;
  };

  // On rattache chaque ligne à son entreprise avant toute création. Cela évite
  // de mélanger des agents provenant de plusieurs entreprises dans un même dossier.
  for (let index = 0; index < lignesAgents.length; index += 1) {
    const ligneAgent = lignesAgents[index];
    const agent = ligneAgent.agent;
    const row = ligneAgent.row;
    const nomEntreprise = entrepriseIndex >= 0 ? row[entrepriseIndex]?.trim() ?? "" : entreprise;
    const secteur = secteurIndex >= 0 ? row[secteurIndex]?.trim() ?? "" : secteurActivite;
    const groupe = obtenirGroupe(nomEntreprise, secteur);
    if (!nomEntreprise) {
      ajouterProbleme(validationIssues, {
        severity: "warning",
        code: "company_missing",
        message: "Le nom de l’entreprise est absent de cette ligne. Il devra être confirmé avant la création.",
        agent: agent.nomComplet,
        rowNumber: index + 2,
      });
    }
    const cleAgent = cleValeur(agent.matricule) && !cleValeur(agent.matricule).startsWith("imp ")
      ? `matricule:${cleValeur(agent.matricule)}`
      : `nom:${cleValeur(agent.nomComplet)}`;
    const agentExistant = groupe.agents.find((candidat) => {
      const cleCandidat = cleValeur(candidat.matricule) && !cleValeur(candidat.matricule).startsWith("imp ")
        ? `matricule:${cleValeur(candidat.matricule)}`
        : `nom:${cleValeur(candidat.nomComplet)}`;
      return cleCandidat === cleAgent;
    });
    if (!agentExistant) {
      groupe.agents.push(agent);
    } else if (cleValeur(agentExistant.nomComplet) !== cleValeur(agent.nomComplet)) {
      ajouterProbleme(validationIssues, {
        severity: "error",
        code: "conflicting_agent",
        message: `Le matricule ${agent.matricule} correspond à plusieurs noms dans le fichier.`,
        company: groupe.nom,
        agent: agent.nomComplet,
        rowNumber: index + 2,
      });
    } else {
      ajouterProbleme(validationIssues, {
        severity: "info",
        code: "duplicate_agent_row",
        message: "Cette personne apparaît plusieurs fois ; une seule fiche agent sera créée et les horaires seront conservés.",
        company: groupe.nom,
        agent: agent.nomComplet,
        rowNumber: index + 2,
      });
    }
    groupe.rows.push(row);
    if (index % 250 === 0) await laisserRespirerLeNavigateur();
  }
  if (agentsFromRows.length === 0 && fallback.agents.length > 0) {
    const groupe = obtenirGroupe(entreprise, secteurActivite);
    groupe.agents.push(...fallback.agents);
    groupe.rows.push(...fallback.rows);
  }
  for (let index = 0; index < plannings.length; index += 1) {
    const planning = plannings[index];
    const groupesPossibles = planning.entrepriseNom
      ? [obtenirGroupe(planning.entrepriseNom)]
      : Array.from(groupes.values()).filter((groupe) => groupe.agents.some((agent) => normaliser(agent.nomComplet) === normaliser(planning.agentNomComplet)));
    const groupe = groupesPossibles.length === 1 ? groupesPossibles[0] : groupesPossibles[0] ?? obtenirGroupe(entreprise, secteurActivite);
    groupe.plannings.push(planning);
    if (index % 250 === 0) await laisserRespirerLeNavigateur();
  }
  const entreprises = Array.from(groupes.values()).map((groupe) => {
    groupe.roles = Array.from(new Set(groupe.agents.map((agent) => agent.poste).filter(Boolean)));
    groupe.horairesDetectes = groupe.plannings.length || groupe.rows.filter((row) => /\d{1,2}\s*[:h]\s*\d{2}/.test(row.join(" ")) || /horaire|planning|crÃ©neau|creneau/i.test(row.join(" "))).length;
    return groupe;
  });
  const agents = entreprises.flatMap((groupe) => groupe.agents);
  const roles = Array.from(new Set(agents.map((agent) => agent.poste).filter(Boolean)));
  const horairesComplets = plannings.length > 0 ? plannings.length : horairesOverride ?? compterHorairesDansTexte(fullText);
  const horairesDetectes = rows.filter((row) => /\d{1,2}\s*[:h]\s*\d{2}/.test(row.join(" ")) || /horaire|planning|créneau|creneau/i.test(row.join(" "))).length;
  const reglesIgnorees = /majoration|taux|règle|regle|12\s*%|35\s*%|50\s*%|100\s*%/i.test(fullText) ? ["Règles ou taux détectés : ils sont affichés à titre informatif et ne seront pas importés."] : [];
  onProgress(90, "Préparation de l’aperçu par entreprise…");
  await laisserRespirerLeNavigateur();
  return { fileName, format, headers: affichageHeaders, rows: affichageRows, entreprises, entreprise: entreprises[0]?.nom ?? entreprise, secteurActivite: entreprises[0]?.secteurActivite ?? secteurActivite, agents, plannings, roles, horairesDetectes: Math.max(horairesDetectes, horairesComplets), reglesIgnorees, validationIssues };
}

type ImportProgressCallback = (progress: number, message: string) => void;

function laisserRespirerLeNavigateur() {
  return new Promise<void>((resolve) => window.setTimeout(resolve, 0));
}

async function lireFichier(file: File, onProgress: ImportProgressCallback = () => undefined): Promise<ImportPreview> {
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  onProgress(5, "Ouverture du fichier…");
  const buffer = await file.arrayBuffer();
  onProgress(15, "Fichier chargé. Préparation de la lecture…");
  await laisserRespirerLeNavigateur();
  if (extension === "xlsx" || extension === "xls") {
    onProgress(25, "Lecture du classeur Excel…");
    const feuilles = lireClasseurExcel(buffer);
    for (let index = 0; index < feuilles.length; index += 1) {
      onProgress(30 + Math.round(((index + 1) / Math.max(feuilles.length, 1)) * 25), `Lecture de la feuille « ${feuilles[index].sheetName} »…`);
      await laisserRespirerLeNavigateur();
    }
    const premiereFeuille = feuilles[0];
    if (!premiereFeuille) throw new Error("Le classeur Excel ne contient aucune feuille exploitable.");
    const feuilleAgents = feuilles.find((feuille) => feuille.agents.data.length > 0)
      ?? feuilles.find((feuille) => feuille.table.data.length > 0)
      ?? premiereFeuille;
    const tousLesTextes = feuilles.map((feuille) => `${feuille.sheetName}\n${feuille.rawRows.map((row) => row.map((cell) => String(cell ?? "")).join(" | ")).join("\n")}`).join("\n");
    const texteAnalyse = tousLesTextes;
    const planningRows = feuilles.flatMap((feuille) => extrairePlanningsDepuisTable(feuille.planning.headers, feuille.planning.data));
    const planningCount = planningRows.length || feuilles.reduce((total, feuille) => total + feuille.planning.data.length, 0);
    onProgress(75, "Vérification des agents et des horaires…");
    await laisserRespirerLeNavigateur();
    const tableAgents = feuilleAgents.agents.data.length > 0 ? feuilleAgents.agents : feuilleAgents.table;
    const resultat = await analyserDonnees(file.name, "Excel", tableAgents.headers, tableAgents.data, texteAnalyse, planningCount || undefined, planningRows, onProgress);
    onProgress(100, "Lecture Excel terminée.");
    return resultat;
  }
  if (extension === "xml") {
    onProgress(35, "Lecture de la structure XML…");
    const text = new TextDecoder().decode(buffer);
    const table = convertirXml(text);
    onProgress(75, "Vérification des données XML…");
    await laisserRespirerLeNavigateur();
    const resultat = await analyserDonnees(file.name, "XML", table.headers, table.data, text, undefined, extrairePlanningsDepuisTexte(text), onProgress);
    onProgress(100, "Lecture XML terminée.");
    return resultat;
  }
  if (extension === "docx") {
    onProgress(35, "Lecture du document Word…");
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    const table = convertirTexteRobuste(result.value);
    onProgress(75, "Vérification des tableaux Word…");
    await laisserRespirerLeNavigateur();
    const resultat = await analyserDonnees(file.name, "Word", table.headers, table.data, result.value, undefined, extrairePlanningsDepuisTexteRobuste(result.value), onProgress);
    onProgress(100, "Lecture Word terminée.");
    return resultat;
  }
  if (extension === "pdf") {
    onProgress(25, "Ouverture du document PDF…");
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
      onProgress(25 + Math.round((pageNumber / Math.max(document.numPages, 1)) * 50), `Lecture de la page ${pageNumber} sur ${document.numPages}…`);
      await laisserRespirerLeNavigateur();
    }
    onProgress(80, "Analyse des tableaux PDF…");
    const table = convertirTexteRobuste(text);
    const resultat = await analyserDonnees(file.name, "PDF", table.headers, table.data, text, undefined, extrairePlanningsDepuisTexteRobuste(text), onProgress);
    onProgress(100, "Lecture PDF terminée.");
    return resultat;
  }
  throw new Error("Format non pris en charge. Utilisez XML, Excel, Word ou PDF.");
}

export default function ImportExportPage() {
  const { entrepriseSelectionnee, agentsEntreprise, entreprises, ajouterEntreprise, rafraichirEntreprises, notifier } = useDonnees();
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [analysisMessage, setAnalysisMessage] = useState("");
  const [showFormatGuide, setShowFormatGuide] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [nomEntrepriseImport, setNomEntrepriseImport] = useState("");
  const [secteurActiviteImport, setSecteurActiviteImport] = useState("");
  const [isCreationModalOpen, setIsCreationModalOpen] = useState(false);
  const [entrepriseImportSelectionnee, setEntrepriseImportSelectionnee] = useState(0);
  const [importSessionId, setImportSessionId] = useState<string | null>(null);
  const [entreprisesImportCreees, setEntreprisesImportCreees] = useState<string[]>([]);
  const [nomsEntreprisesImport, setNomsEntreprisesImport] = useState<Record<string, string>>({});
  const [secteursEntreprisesImport, setSecteursEntreprisesImport] = useState<Record<string, string>>({});
  const [historiqueImports, setHistoriqueImports] = useState<ImportHistoryItem[]>([]);
  const [historiqueImportsOuvert, setHistoriqueImportsOuvert] = useState(false);

  useEffect(() => {
    void lireHistoriqueImports().then(setHistoriqueImports).catch(() => undefined);
  }, []);

  const valeursInitialesEntreprise = useMemo(() => {
    if (!preview) return undefined;
    const groupe = preview.entreprises[entrepriseImportSelectionnee] ?? preview.entreprises[0];
    if (!groupe) return undefined;
    const nom = nomsEntreprisesImport[groupe.key] ?? groupe.nom;
    const secteur = secteursEntreprisesImport[groupe.key] ?? groupe.secteurActivite;
    return {
      entreprise: {
        nom,
        secteur,
        adresse: "",
        telephone: "",
        email: "",
      },
      postes: groupe.roles,
      agents: groupe.agents,
      plannings: groupe.plannings,
    };
  }, [entrepriseImportSelectionnee, nomsEntreprisesImport, preview, secteursEntreprisesImport]);

  const exportRows = useMemo<ExcelCell[][]>(() => [
    ["Entreprise", "Secteur d'activité", "Agent", "Matricule", "Poste / rôle", "Régime", "Durée hebdomadaire", "Statut"],
    ...agentsEntreprise.map((agent) => [entrepriseSelectionnee?.nom ?? "", entrepriseSelectionnee?.secteur ?? "", agent.nomComplet, agent.matricule, agent.poste, agent.libelleRegime, agent.dureeReferenceSemaine, agent.statut]),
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
    let sessionIdLocal: string | null = null;
    let fichierDejaImporte = false;
    const sessionPromise = demarrerImport(file).then(({ id, duplicateOf }) => {
      sessionIdLocal = id;
      setImportSessionId(id);
      fichierDejaImporte = Boolean(duplicateOf);
      return id;
    }).catch(() => null);
    setIsReading(true);
    setAnalysisProgress(3);
    setAnalysisMessage("Analyse du document en cours… L’application lit les données et prépare leur vérification.");
    setError("");
    setMessage("");
    const lenteurTimer = window.setTimeout(() => {
      setAnalysisMessage("La lecture prend plus de temps que prévu. Le fichier est volumineux ; l’application poursuit l’analyse.");
    }, 8000);
    try {
      const donneesLues = await lireFichier(file, (progress, phase) => {
        setAnalysisProgress(progress);
        setAnalysisMessage(phase);
        if (sessionIdLocal && (progress === 100 || progress >= 95 || progress % 10 === 0)) {
          void mettreAJourImport(sessionIdLocal, {
            status: progress >= 75 ? "analyzing" : "reading",
            progressPercent: progress,
            eventType: "progress",
            eventMessage: phase,
          }).catch(() => undefined);
        }
      });
      const sessionId = sessionIdLocal ?? await sessionPromise;
      if (sessionId) {
        const companies: ImportCompanySummary[] = donneesLues.entreprises.map((groupe) => ({
          companyKey: groupe.key,
          companyName: groupe.nom,
          sector: groupe.secteurActivite,
          detectedAgents: groupe.agents.length,
          detectedPlannings: groupe.plannings.length,
        }));
        void mettreAJourImport(sessionId, {
          status: "ready",
          progressPercent: 100,
          totalRows: donneesLues.rows.length,
           validRows: Math.max(0, donneesLues.rows.length - donneesLues.validationIssues.filter((issue) => issue.severity === "error").length),
           invalidRows: donneesLues.validationIssues.filter((issue) => issue.severity === "error").length,
          detectedCompanies: donneesLues.entreprises.length,
          detectedAgents: donneesLues.agents.length,
          detectedPlannings: donneesLues.plannings.length,
          companies,
           errors: donneesLues.validationIssues.map((issue) => ({ rowNumber: issue.rowNumber, errorCode: issue.code, errorMessage: issue.message, rawValue: issue.agent, severity: issue.severity })),
          eventType: "ready",
          eventMessage: "Analyse terminée. Vérification utilisateur requise.",
        }).catch(() => undefined);
      }
      const nomsExistants = new Set(entreprises.map((item) => normaliser(item.nom)));
      const doublonsEntreprises: ImportValidationIssue[] = donneesLues.entreprises
        .filter((groupe) => groupe.nom && nomsExistants.has(normaliser(groupe.nom)))
        .map((groupe) => ({
          severity: "warning" as const,
          code: "company_exists",
          message: `Une entreprise portant déjà le nom « ${groupe.nom} » existe. Vérifiez avant de créer un doublon.`,
          company: groupe.nom,
        }));
       const doublonFichier: ImportValidationIssue[] = fichierDejaImporte ? [{ severity: "warning", code: "file_duplicate", message: "Ce fichier a déjà été importé auparavant. Vérifiez l’historique avant de créer une nouvelle entreprise." }] : [];
       const validationIssues = [...donneesLues.validationIssues, ...doublonsEntreprises, ...doublonFichier];
       setPreview({ ...donneesLues, validationIssues });
      setNomEntrepriseImport(donneesLues.entreprise || "");
      setSecteurActiviteImport(donneesLues.secteurActivite || "");
      setEntrepriseImportSelectionnee(0);
      setEntreprisesImportCreees([]);
      setNomsEntreprisesImport(Object.fromEntries(donneesLues.entreprises.map((groupe) => [groupe.key, groupe.nom])));
      setSecteursEntreprisesImport(Object.fromEntries(donneesLues.entreprises.map((groupe) => [groupe.key, groupe.secteurActivite])));
       if (sessionIdLocal) {
         void mettreAJourImport(sessionIdLocal, {
           errors: validationIssues.map((issue) => ({ rowNumber: issue.rowNumber, errorCode: issue.code, errorMessage: issue.message, rawValue: issue.agent, severity: issue.severity })),
           eventType: "validation",
           eventMessage: validationIssues.length > 0 ? "Contrôle terminé : vérification requise avant création." : "Contrôle terminé sans anomalie détectée.",
         }).catch(() => undefined);
       }
       void lireHistoriqueImports().then(setHistoriqueImports).catch(() => undefined);
      setMessage("Fichier lu. Vérifiez les données avant toute création.");
    } catch (readError) {
      const messageErreur = readError instanceof Error ? readError.message : "Le fichier n’a pas pu être lu.";
      const sessionId = sessionIdLocal ?? await sessionPromise;
      if (sessionId) void mettreAJourImport(sessionId, { status: "failed", progressPercent: 100, errorMessage: messageErreur, eventType: "failed", eventMessage: messageErreur }).catch(() => undefined);
      setError(messageErreur);
      setPreview(null);
    } finally {
      window.clearTimeout(lenteurTimer);
      setIsReading(false);
      setAnalysisProgress(0);
      setAnalysisMessage("");
    }
  };

  const enregistrerHistorique = (fileName: string, size: number, fichier?: Blob) => {
    void enregistrerExportHistorique({ fileName, exportType: "import-export", periodLabel: entrepriseSelectionnee?.nom ?? "Import / Export", fileSizeBytes: size, fichier, entrepriseId: entrepriseSelectionnee?.id });
  };

  const exporterXml = () => {
    const rows = agentsEntreprise.map((agent) => `  <agent><nom>${echapperXml(agent.nomComplet)}</nom><matricule>${echapperXml(agent.matricule)}</matricule><poste>${echapperXml(agent.poste)}</poste><regime>${echapperXml(agent.libelleRegime)}</regime><duree>${agent.dureeReferenceSemaine}</duree><statut>${agent.statut}</statut></agent>`).join("\n");
    const content = `<?xml version="1.0" encoding="UTF-8"?>\n<entreprise nom="${echapperXml(entrepriseSelectionnee?.nom ?? "")}" secteur="${echapperXml(entrepriseSelectionnee?.secteur ?? "")}">\n  <secteurActivite>${echapperXml(entrepriseSelectionnee?.secteur ?? "")}</secteurActivite>\n${rows}\n</entreprise>`;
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

  const exporterModeleImportComplet = () => {
    const workbook = XLSX.utils.book_new();
    const headers = ["Entreprise", "Secteur d'activité", "Agent / nom complet", "Matricule", "Poste / fonction", "Régime / catégorie", "Durée hebdomadaire", "Salaire mensuel", "Statut", "Jour", "Date", "Heure de début", "Heure de fin"];
    const lignesLibres = Array.from({ length: 100 }, () => Array.from({ length: headers.length }, () => ""));
    const sheet = XLSX.utils.aoa_to_sheet([headers, ...lignesLibres]);
    const styliserFeuille = (worksheet: XLSX.WorkSheet, largeurColonnes: number[]) => {
      worksheet["!cols"] = largeurColonnes.map((wch) => ({ wch }));
      worksheet["!autofilter"] = { ref: `A1:${XLSX.utils.encode_col(largeurColonnes.length - 1)}101` };
      worksheet["!freeze"] = { xSplit: 0, ySplit: 1 };
      for (let column = 0; column < largeurColonnes.length; column += 1) {
        const cell = XLSX.utils.encode_cell({ r: 0, c: column });
        if (worksheet[cell]) worksheet[cell].s = { fill: { fgColor: { rgb: "1C6943" } }, font: { bold: true, color: { rgb: "FFFFFF" } }, alignment: { horizontal: "center", vertical: "center", wrapText: true } };
      }
    };
    styliserFeuille(sheet, [24, 22, 28, 16, 24, 26, 22, 20, 14, 14, 16, 20, 18]);
    XLSX.utils.book_append_sheet(workbook, sheet, "Import");
    const fileName = "modele-import-entreprise-planning.xlsx";
    const content = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    const size = telechargerBlob(new Blob([content], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), fileName);
    enregistrerHistorique(fileName, size);
    notifier("Modèle Excel téléchargé sur une seule feuille Import.", "success");
  };

  const ouvrirCreationDepuisImport = (eventOuIndex?: number | MouseEvent<HTMLButtonElement>) => {
    const index = typeof eventOuIndex === "number" ? eventOuIndex : entrepriseImportSelectionnee;
    if (!preview || preview.entreprises.length === 0) return;
    const groupe = preview.entreprises[index];
    if (!groupe || groupe.agents.length === 0) return;
    const nomEntreprise = (nomsEntreprisesImport[groupe.key] ?? groupe.nom).trim();
    if (!nomEntreprise) {
      setError("Saisissez le nom de l’entreprise avant de créer les données importées.");
      return;
    }
    setError("");
    setEntrepriseImportSelectionnee(index);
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
      const groupe = preview?.entreprises[entrepriseImportSelectionnee];
      if (groupe) setEntreprisesImportCreees((precedentes) => Array.from(new Set([...precedentes, groupe.key])));
      void lireHistoriqueImports().then(setHistoriqueImports).catch(() => undefined);
      if (importSessionId) void mettreAJourImport(importSessionId, { status: "completed", progressPercent: 100, eventType: "completed", eventMessage: `Entreprise « ${entreprise.nom} » créée après vérification.` }).catch(() => undefined);
      setIsCreationModalOpen(false);
    } finally {
      setIsCreating(false);
    }
  };

  const modifierNomEntreprisePrincipale = (value: string) => {
    setNomEntrepriseImport(value);
    const groupe = preview?.entreprises[0];
    if (groupe) setNomsEntreprisesImport((precedents) => ({ ...precedents, [groupe.key]: value }));
  };

  const modifierSecteurEntreprisePrincipale = (value: string) => {
    setSecteurActiviteImport(value);
    const groupe = preview?.entreprises[0];
    if (groupe) setSecteursEntreprisesImport((precedents) => ({ ...precedents, [groupe.key]: value }));
  };

  const groupeImportSelectionne = preview?.entreprises[entrepriseImportSelectionnee] ?? preview?.entreprises[0];
  const lignesImportSelectionnees = groupeImportSelectionne?.rows.length
    ? groupeImportSelectionne.rows
    : preview?.rows ?? [];

  const exporterRapportImport = () => {
    if (!preview) return;
    const lignes = [
      ["Gravité", "Code", "Entreprise", "Agent", "Ligne", "Message"],
      ...preview.validationIssues.map((issue) => [issue.severity, issue.code, issue.company ?? "", issue.agent ?? "", issue.rowNumber ? String(issue.rowNumber) : "", issue.message]),
    ];
    const contenu = lignes.map((ligne) => ligne.map((cellule) => `"${String(cellule).replace(/"/g, '""')}"`).join(";")).join("\n");
    const blob = new Blob(["\ufeff" + contenu], { type: "text/csv;charset=utf-8" });
    telechargerBlob(blob, `rapport-import-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const importBloqueParErreur = preview?.validationIssues.some((issue) => issue.severity === "error") ?? false;

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-7 p-6 md:p-8">
      <header className="border-b border-gray-200/60 pb-6">
        <div className="flex items-center gap-3 text-[#264387]"><ArrowDownToLine className="h-7 w-7 text-[#1c6943]" /><h1 className="text-2xl font-bold tracking-tight">Import / Export</h1></div>
        <p className="mt-1 text-sm font-medium text-gray-600">Importez des données vérifiables ou exportez les informations de l’entreprise dans le format souhaité.</p>
      </header>

      {(message || error) && <div className={`rounded-2xl border px-5 py-4 text-sm font-medium ${error ? "border-red-200 bg-red-50 text-red-700" : "border-emerald-200 bg-emerald-50 text-[#1c6943]"}`}>{error || message}</div>}
      {isReading && <div role="status" aria-live="polite" className="rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-50 via-white to-emerald-50 px-5 py-4 text-sm font-semibold text-[#264387] shadow-sm">
        <div className="flex items-center gap-3"><span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[#1c6943] shadow-sm"><Loader2 className="h-5 w-5 animate-spin" /><span className="absolute h-2 w-2 rounded-full bg-emerald-400 animate-ping" /></span><span className="min-w-0 flex-1">{analysisMessage}</span><span className="tabular-nums text-xs font-bold">{analysisProgress}%</span></div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-blue-100" aria-label={`Progression de l’analyse : ${analysisProgress}%`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={analysisProgress}><div className="relative h-full rounded-full bg-gradient-to-r from-[#264387] via-[#3887c9] to-[#1c6943] transition-[width] duration-500 ease-out" style={{ width: `${analysisProgress}%` }}><span className="absolute inset-y-0 right-0 w-20 -translate-x-2 bg-white/40 blur-sm animate-pulse" /></div></div>
      </div>}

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

      <section className="overflow-hidden rounded-[28px] border border-gray-100 bg-white shadow-sm">
        <button type="button" onClick={() => setHistoriqueImportsOuvert((ouvert) => !ouvert)} className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left hover:bg-gray-50">
          <span><span className="block font-semibold text-gray-900">Historique des imports</span><span className="mt-1 block text-sm text-gray-500">Retrouvez les fichiers analysés et l’état de leur traitement.</span></span>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-[#264387]">{historiqueImports.length} import{historiqueImports.length > 1 ? "s" : ""}</span>
        </button>
        {historiqueImportsOuvert && <div className="border-t border-gray-100 px-6 py-5">
          {historiqueImports.length === 0 ? <p className="text-sm text-gray-500">Aucun import enregistré pour le moment.</p> : <div className="divide-y divide-gray-100">
            {historiqueImports.slice(0, 10).map((item) => <div key={item.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0"><p className="truncate text-sm font-semibold text-gray-900">{item.fileName}</p><p className="text-xs text-gray-500">{item.fileFormat.toUpperCase()} · {new Date(item.createdAt).toLocaleString("fr-FR")} · {item.detectedCompanies} entreprise{item.detectedCompanies > 1 ? "s" : ""} · {item.detectedAgents} agent{item.detectedAgents > 1 ? "s" : ""}</p></div>
              <span className={`w-fit rounded-full px-2.5 py-1 text-xs font-semibold ${item.status === "failed" ? "bg-red-50 text-red-700" : item.status === "ready" || item.status === "completed" ? "bg-emerald-50 text-emerald-700" : "bg-blue-50 text-[#264387]"}`}>{item.status === "ready" ? "À vérifier" : item.status === "completed" ? "Terminé" : item.status === "failed" ? "Échec" : item.status}</span>
            </div>)}
          </div>}
        </div>}
      </section>

      {preview && <section className="overflow-hidden rounded-[28px] border border-gray-100 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-gray-100 px-6 py-5 md:flex-row md:items-center md:justify-between"><div><h2 className="font-semibold text-gray-900">Vérification : {preview.fileName}</h2><p className="mt-1 text-xs text-gray-500">{preview.format} · {preview.rows.length} ligne{preview.rows.length > 1 ? "s" : ""} détectée{preview.rows.length > 1 ? "s" : ""}</p></div><CheckCircle2 className="h-5 w-5 text-[#1c6943]" /></div>
        <div className="grid gap-4 border-b border-gray-100 bg-gray-50/60 p-6 sm:grid-cols-2 lg:grid-cols-4"><label className="sm:col-span-2"><span className="text-xs font-semibold uppercase text-gray-400">Nom de l’entreprise</span><input value={nomEntrepriseImport} onChange={(event) => modifierNomEntreprisePrincipale(event.target.value)} placeholder="Saisir le nom de l’entreprise" className="mt-1 w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-900 outline-none focus:border-[#264387] focus:ring-2 focus:ring-[#264387]/20" /></label><div><p className="text-xs font-semibold uppercase text-gray-400">Agents détectés dans le fichier</p><p className="mt-1 font-semibold text-gray-900">{preview.agents.length}</p></div><div><p className="text-xs font-semibold uppercase text-gray-400">Rôles détectés</p><p className="mt-1 font-semibold text-gray-900">{preview.roles.length ? preview.roles.join(", ") : "Aucun"}</p></div><div><p className="text-xs font-semibold uppercase text-gray-400">Horaires détectés</p><p className="mt-1 font-semibold text-gray-900">{preview.horairesDetectes}</p></div></div>
        <div className="border-b border-gray-100 bg-gray-50/60 px-6 pb-5"><label className="block max-w-xl"><span className="text-xs font-semibold uppercase text-gray-400">Secteur d’activité détecté</span><input value={secteurActiviteImport} onChange={(event) => modifierSecteurEntreprisePrincipale(event.target.value)} placeholder="Saisir le secteur d’activité si absent du fichier" className="mt-1 w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-900 outline-none focus:border-[#264387] focus:ring-2 focus:ring-[#264387]/20" /></label></div>
        {preview.entreprises.length > 1 && <div className="border-b border-gray-100 bg-[#f7faf9] p-6">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div><p className="text-xs font-bold uppercase tracking-wider text-[#1c6943]">Entreprises détectées séparément</p><p className="mt-1 text-sm text-gray-600">Chaque carte sera créée dans un dossier indépendant avec ses propres agents et horaires.</p></div>
            <span className="text-sm font-semibold text-[#264387]">{entreprisesImportCreees.length} / {preview.entreprises.length} créée{entreprisesImportCreees.length > 1 ? "s" : ""}</span>
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {preview.entreprises.map((groupe, index) => {
              const estCreee = entreprisesImportCreees.includes(groupe.key);
              return <article key={groupe.key} className={`rounded-2xl border p-4 ${estCreee ? "border-emerald-200 bg-emerald-50/70" : "border-gray-200 bg-white"}`}>
                <div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-gray-900">Entreprise {index + 1}</p><p className="mt-1 text-xs text-gray-500">{groupe.agents.length} agent{groupe.agents.length > 1 ? "s" : ""} · {groupe.plannings.length} horaire{groupe.plannings.length > 1 ? "s" : ""}</p></div><CheckCircle2 className={`h-5 w-5 ${estCreee ? "text-emerald-600" : "text-gray-300"}`} /></div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2"><input aria-label={`Nom de l'entreprise ${index + 1}`} value={nomsEntreprisesImport[groupe.key] ?? groupe.nom} onChange={(event) => setNomsEntreprisesImport((precedents) => ({ ...precedents, [groupe.key]: event.target.value }))} disabled={estCreee} className="rounded-xl border border-gray-300 px-3 py-2 text-sm font-semibold text-gray-900 outline-none focus:border-[#264387]" placeholder="Nom de l'entreprise" /><input aria-label={`Secteur de l'entreprise ${index + 1}`} value={secteursEntreprisesImport[groupe.key] ?? groupe.secteurActivite} onChange={(event) => setSecteursEntreprisesImport((precedents) => ({ ...precedents, [groupe.key]: event.target.value }))} disabled={estCreee} className="rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900 outline-none focus:border-[#264387]" placeholder="Secteur d'activité" /></div>
                <div className="mt-3 flex items-center justify-between gap-3"><p className="text-xs text-gray-500">Rôles : {groupe.roles.length > 0 ? groupe.roles.join(", ") : "à vérifier"}</p><button type="button" onClick={() => ouvrirCreationDepuisImport(index)} disabled={estCreee || isCreating || !(nomsEntreprisesImport[groupe.key] ?? groupe.nom).trim() || !(secteursEntreprisesImport[groupe.key] ?? groupe.secteurActivite).trim()} className="rounded-xl bg-[#1c6943] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#155435] disabled:cursor-not-allowed disabled:bg-gray-300">{estCreee ? "Entreprise créée" : "Vérifier et créer"}</button></div>
              </article>;
            })}
          </div>
        </div>}
        {preview.entreprises.length > 1 && <div className="border-b border-gray-100 bg-white px-6 py-5"><label className="block max-w-xl"><span className="text-xs font-bold uppercase tracking-wider text-[#264387]">Entreprise affichée dans le tableau</span><select value={entrepriseImportSelectionnee} onChange={(event) => setEntrepriseImportSelectionnee(Number(event.target.value))} className="mt-2 w-full rounded-xl border border-[#264387]/30 bg-white px-3 py-3 text-sm font-semibold text-gray-900 outline-none focus:border-[#264387] focus:ring-2 focus:ring-[#264387]/20">{preview.entreprises.map((groupe, index) => <option key={groupe.key} value={index}>{groupe.nom || `Entreprise ${index + 1}`} — {groupe.agents.length} agent{groupe.agents.length > 1 ? "s" : ""}</option>)}</select></label><p className="mt-2 text-xs text-gray-500">Le tableau ci-dessous présente uniquement les agents de cette entreprise.</p></div>}
        {preview.reglesIgnorees.map((warning) => <p key={warning} className="mx-6 mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{warning}</p>)}
        {preview.validationIssues.length > 0 && <div className="mx-6 mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-amber-950">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><p className="font-semibold">Contrôle avant création</p><p className="mt-1 text-sm">{preview.validationIssues.filter((issue) => issue.severity === "error").length} erreur{preview.validationIssues.filter((issue) => issue.severity === "error").length > 1 ? "s" : ""} et {preview.validationIssues.filter((issue) => issue.severity !== "error").length} remarque{preview.validationIssues.filter((issue) => issue.severity !== "error").length > 1 ? "s" : ""}. Les doublons d’horaires sont regroupés sur un seul agent.</p></div><button type="button" onClick={exporterRapportImport} className="inline-flex shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100">Télécharger le rapport</button></div>
          <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto text-xs">{preview.validationIssues.slice(0, 25).map((issue, index) => <li key={`${issue.code}-${issue.rowNumber ?? ""}-${index}`}><span className={`mr-2 inline-flex rounded-full px-1.5 py-0.5 font-bold uppercase ${issue.severity === "error" ? "bg-red-100 text-red-700" : issue.severity === "warning" ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-700"}`}>{issue.severity}</span>{issue.message}</li>)}</ul>
        </div>}
         {preview.plannings.length > 0 && <p className="mx-6 mt-5 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-medium text-[#264387]">{preview.plannings.length} créneau{preview.plannings.length > 1 ? "x" : ""} de planning seront associés automatiquement aux agents détectés.</p>}
        <div className="overflow-x-auto p-6"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-[#264387]">{groupeImportSelectionne?.nom || "Entreprise détectée"}</p><p className="text-xs text-gray-500">{lignesImportSelectionnees.length} ligne{lignesImportSelectionnees.length > 1 ? "s" : ""} affichée{lignesImportSelectionnees.length > 1 ? "s" : ""} sur {preview.rows.length} dans le fichier</p></div><table className="w-full min-w-[720px] border-collapse text-left text-sm"><thead><tr className="bg-gray-50 text-xs font-bold uppercase text-gray-500">{preview.headers.map((header, index) => <th key={`${header}-${index}`} className="border border-gray-200 px-3 py-3">{header}</th>)}</tr></thead><tbody>{lignesImportSelectionnees.slice(0, 50).map((row, rowIndex) => <tr key={rowIndex} className="border-b border-gray-100">{preview.headers.map((_, columnIndex) => <td key={columnIndex} className="border-x border-gray-100 px-3 py-2 text-gray-700">{row[columnIndex] ?? ""}</td>)}</tr>)}</tbody></table>{lignesImportSelectionnees.length > 50 && <p className="mt-3 text-xs text-gray-500">Aperçu limité aux 50 premières lignes de cette entreprise. Toutes les lignes ont été lues.</p>}</div>
         <div className="flex flex-col gap-3 border-t border-gray-100 px-6 py-5 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-gray-500">La création ne modifie aucune règle de calcul ni règle de majoration.{importBloqueParErreur && " Corrigez les erreurs signalées avant de créer."}</p><button type="button" disabled={preview.agents.length === 0 || isCreating || !nomEntrepriseImport.trim() || importBloqueParErreur} onClick={ouvrirCreationDepuisImport} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#1c6943] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-gray-300">{isCreating && <Loader2 className="h-4 w-4 animate-spin" />}Vérifier et créer l’entreprise</button></div>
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
            <section><h3 className="font-bold text-gray-900">Tableau unique — Excel, Word ou PDF</h3><p className="mt-1">Le modèle Excel contient une seule feuille « Import ». Une ligne correspond à un agent ; les colonnes de planning peuvent être remplies sur la même ligne. Si un agent a plusieurs créneaux, répétez sa ligne avec le même nom et le même matricule.</p><div className="mt-3 overflow-x-auto rounded-2xl border border-gray-200"><table className="min-w-[1400px] w-full border-collapse text-left"><thead className="bg-gray-50 text-xs uppercase text-gray-500"><tr>{["Entreprise", "Secteur d’activité", "Agent / nom complet", "Matricule", "Poste / fonction", "Régime / catégorie", "Durée hebdomadaire", "Salaire mensuel", "Statut", "Jour", "Date", "Heure de début", "Heure de fin"].map((header) => <th key={header} className="border-b border-gray-200 px-3 py-3">{header}</th>)}</tr></thead><tbody><tr>{["Pharmacie Centrale", "Pharmacie", "Dupont Jean", "4021", "Vendeur", "Équivalence Vente", "46 h", "180000 FCFA", "Actif", "Lundi", "2026-07-27", "08:00", "17:30"].map((value, index) => <td key={`${value}-${index}`} className="border-b px-3 py-3">{value}</td>)}</tr></tbody></table></div></section>
            <section className="rounded-2xl border border-blue-200 bg-blue-50 px-4 py-4"><p className="font-semibold text-[#264387]">Règles importantes</p><ul className="mt-2 list-disc space-y-1 pl-5"><li>Le modèle Excel à télécharger comporte une seule feuille et un seul tableau.</li><li>Les heures doivent être écrites au format 08:00, 17:30 ou 8 h, 17 h 30.</li><li>Pour un PDF, le texte doit être sélectionnable ; un PDF scanné peut nécessiter une reconnaissance OCR.</li><li>Les règles de calcul et les taux de majoration ne doivent pas être inclus comme données à modifier.</li><li>Le fichier est toujours vérifié avant la création de l’entreprise et des agents.</li></ul></section>
          </div>
        </div>
      </div>}
    </div>
  );
}
