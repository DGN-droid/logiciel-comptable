export interface PlanningGrilleBloc {
  titre?: string;
  semaine?: string;
  tableau: string[][];
}

export interface PlanningPdfLine {
  y: number;
  items: Array<{ x: number; value: string }>;
}

export interface PlanningPdfPage {
  lines: PlanningPdfLine[];
}

export interface PlanningGrilleAgent {
  nomComplet: string;
  entreprise: string;
  role: string;
  horaires: string[];
}

export interface PlanningGrilleResultat {
  detecte: boolean;
  entreprise: string;
  secteurActivite: string;
  headers: string[];
  rows: string[][];
  agentHeaders: string[];
  agentRows: string[][];
  rowsParEntreprise: Record<string, string[][]>;
  agents: PlanningGrilleAgent[];
  plannings: Array<{
    agentNomComplet: string;
    date: string;
    heureDebut: string;
    heureFin: string;
    entrepriseNom: string;
  }>;
}

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const MOIS: Record<string, number> = {
  janvier: 1,
  fevrier: 2,
  février: 2,
  mars: 3,
  avril: 4,
  mai: 5,
  juin: 6,
  juillet: 7,
  aout: 8,
  août: 8,
  septembre: 9,
  octobre: 10,
  novembre: 11,
  decembre: 12,
  décembre: 12,
};

function normaliser(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

function dateLocaleVersIso(annee: number, mois: number, jour: number) {
  const date = new Date(annee, mois - 1, jour);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function trouverDateDebut(semaine: string) {
  const texte = normaliser(semaine);
  const match = texte.match(/(?:lundi\s+)?(\d{1,2})\s+([a-zéû]+)\s+(\d{4})/i);
  if (!match) return "";
  const mois = MOIS[match[2]] ?? MOIS[normaliser(match[2])];
  return mois ? dateLocaleVersIso(Number(match[3]), mois, Number(match[1])) : "";
}

function ajouterJours(dateIso: string, nombre: number) {
  if (!dateIso) return "";
  const [annee, mois, jour] = dateIso.split("-").map(Number);
  return dateLocaleVersIso(annee, mois, jour + nombre);
}

function extraireEntreprise(texte: string) {
  const match = texte.match(/planning\s+du\s+personnel\s+de\s+(.+?)(?:\r?\n|$)/i);
  const contenu = match?.[1]?.trim() || "";
  if (!contenu || /^\[.*\]$/.test(contenu)) return "";
  return contenu.split(/\s*:\s*/, 1)[0]?.trim() || "";
}

function extraireSecteur(texte: string) {
  const titre = texte.match(/planning\s+du\s+personnel\s+de\s+(.+?)(?:\r?\n|$)/i)?.[1]?.trim() || "";
  if (titre && !/^\[.*\]$/.test(titre)) {
    const separateur = titre.indexOf(":");
    if (separateur >= 0) {
      const secteurDuTitre = titre.slice(separateur + 1).trim();
      if (secteurDuTitre && !/^secteur\s+d['’]?activit[eé]$/i.test(secteurDuTitre)) return secteurDuTitre;
    }
  }
  const match = texte.match(/(?:secteur\s+d[’']?activite|secteur|activite)\s*[:=-]\s*([^\r\n]+)/i);
  return match?.[1]?.trim() || "";
}

function trouverEntete(tableau: string[][]) {
  return tableau.findIndex((ligne) => {
    const valeurs = ligne.map(normaliser);
    return valeurs.some((valeur) => valeur === "horaire" || valeur === "horaires")
      && JOURS.filter((jour) => valeurs.includes(jour)).length >= 4;
  });
}

function trouverCreneau(value: string) {
  const compact = normaliser(value).replace(/\s+/g, "");
  const match = compact.match(/^(\d{1,2})h(?:[:](\d{2}))?[-–—](\d{1,2})h(?:[:](\d{2}))?$/i);
  if (!match) return null;
  const debut = `${String(Number(match[1])).padStart(2, "0")}:${match[2] ?? "00"}`;
  const fin = `${String(Number(match[3])).padStart(2, "0")}:${match[4] ?? "00"}`;
  return { debut, fin };
}

function nomsDansCellule(value: string) {
  return value
    .split(/\r?\n|;|•|\u2022/)
    .map((nom) => nom.replace(/\s+/g, " ").trim())
    .filter((nom) => nom && !/^(vide|neant|néant|-|—)$/i.test(normaliser(nom)));
}

function creerAgent(nomComplet: string, entreprise: string, role: string, horaires: string[]): PlanningGrilleAgent {
  return {
    nomComplet,
    entreprise,
    role,
    horaires,
  };
}

export function lirePlanningGrille(blocs: PlanningGrilleBloc[], texteComplet = ""): PlanningGrilleResultat {
  const entrepriseGlobale = extraireEntreprise(texteComplet) || blocs.map((bloc) => extraireEntreprise(`${bloc.titre ?? ""}\n${bloc.semaine ?? ""}`)).find(Boolean) || "";
  const secteurActivite = extraireSecteur(texteComplet)
    || blocs.map((bloc) => extraireSecteur(`${bloc.titre ?? ""}\n${bloc.semaine ?? ""}`)).find(Boolean)
    || "";
  const plannings: PlanningGrilleResultat["plannings"] = [];
  const nomsAvecEntreprise = new Map<string, { nom: string; entreprise: string }>();
  const lignesParEntreprise = new Map<string, string[][]>();
  const lignesDuFichier: string[][] = [];
  const rolesParAgent = new Map<string, string>();
  let premierEntete: string[] = [];

  for (const bloc of blocs) {
    const tableau = bloc.tableau.map((ligne) => ligne.map((cellule) => String(cellule ?? "").replace(/\u00a0/g, " ").trim()));
    const enteteIndex = trouverEntete(tableau);
    if (enteteIndex < 0) continue;
    const entete = tableau[enteteIndex];
    if (premierEntete.length === 0) premierEntete = entete;
    const entreprise = extraireEntreprise(`${bloc.titre ?? ""}\n${bloc.semaine ?? ""}`) || entrepriseGlobale;
    const cleEntreprise = normaliser(entreprise) || "entreprise-importee";
    const lignesEntreprise = lignesParEntreprise.get(cleEntreprise) ?? [];
    lignesParEntreprise.set(cleEntreprise, lignesEntreprise);
    const semaine = trouverDateDebut(bloc.semaine ?? texteComplet);
    if (!semaine) continue;
    const colonnesJours = JOURS.map((jour) => entete.findIndex((cellule) => normaliser(cellule) === jour));
    const colonneRole = entete.findIndex((cellule) => normaliser(cellule) === "role");
    for (const ligne of tableau.slice(enteteIndex + 1)) {
      const creneau = trouverCreneau(ligne[0] ?? "");
      if (!creneau) continue;
      const ligneSource = ligne.slice(0, Math.max(entete.length, ligne.length));
      lignesDuFichier.push(ligneSource);
      lignesEntreprise.push(ligneSource);
      for (let jourIndex = 0; jourIndex < colonnesJours.length; jourIndex += 1) {
        const colonne = colonnesJours[jourIndex];
        if (colonne < 0) continue;
        for (const nom of nomsDansCellule(ligne[colonne] ?? "")) {
          const cle = `${normaliser(entreprise)}|${normaliser(nom)}`;
          nomsAvecEntreprise.set(cle, { nom, entreprise });
          const role = colonneRole >= 0 ? String(ligne[colonneRole] ?? "").trim() : "";
          if (role && !rolesParAgent.has(cle)) rolesParAgent.set(cle, role);
          plannings.push({ agentNomComplet: nom, date: ajouterJours(semaine, jourIndex), heureDebut: creneau.debut, heureFin: creneau.fin, entrepriseNom: entreprise });
        }
      }
    }
  }

  const agentsAvecExtras = Array.from(nomsAvecEntreprise.values());
  const horairesParAgent = new Map<string, string[]>();
  for (const planning of plannings) {
    const cle = `${normaliser(planning.entrepriseNom)}|${normaliser(planning.agentNomComplet)}`;
    const horaires = horairesParAgent.get(cle) ?? [];
    const horaire = `${planning.date} ${planning.heureDebut}-${planning.heureFin}`;
    if (!horaires.includes(horaire)) horaires.push(horaire);
    horairesParAgent.set(cle, horaires);
  }
  const agents = agentsAvecExtras.map((agent) => creerAgent(
    agent.nom,
    agent.entreprise,
    rolesParAgent.get(`${normaliser(agent.entreprise)}|${normaliser(agent.nom)}`) ?? "",
    horairesParAgent.get(`${normaliser(agent.entreprise)}|${normaliser(agent.nom)}`) ?? [],
  ));
  return {
    detecte: plannings.length > 0 && agents.length > 0,
    entreprise: agents[0]?.entreprise || entrepriseGlobale,
    secteurActivite,
    headers: premierEntete,
    rows: lignesDuFichier,
    agentHeaders: ["Entreprise", "Agent / nom complet", "Rôle", "Créneaux détectés"],
    agentRows: agents.map((agent) => [agent.entreprise, agent.nomComplet, agent.role, agent.horaires.join(" · ")]),
    rowsParEntreprise: Object.fromEntries(lignesParEntreprise),
    agents,
    plannings,
  };
}

export function extraireBlocsDepuisHtml(html: string): PlanningGrilleBloc[] {
  if (typeof DOMParser === "undefined") return [];
  const document = new DOMParser().parseFromString(html, "text/html");
  const tables = Array.from(document.querySelectorAll("table"));
  const texteAvecSauts = (node: Node): string => {
    if (node.nodeType === 3) return node.textContent ?? "";
    if (node.nodeName.toLowerCase() === "br") return "\n";
    return Array.from(node.childNodes).map(texteAvecSauts).join("");
  };
  return tables.map((table) => {
    let parent = table.previousElementSibling;
    let semaine = "";
    let titre = "";
    while (parent) {
      const texte = parent.textContent?.replace(/\s+/g, " ").trim() ?? "";
      if (!semaine && /semaine\s+du/i.test(texte)) semaine = texte;
      if (!titre && /planning\s+du\s+personnel/i.test(texte)) titre = texte;
      if (semaine && titre) break;
      parent = parent.previousElementSibling;
    }
    const tableau = Array.from(table.querySelectorAll("tr")).map((ligne) => Array.from(ligne.querySelectorAll("th,td")).map((cellule) => {
      return texteAvecSauts(cellule).replace(/\u00a0/g, " ").replace(/[ \t]+\n/g, "\n").trim();
    }));
    return { titre, semaine, tableau };
  });
}

export function extraireBlocsDepuisExcel(rawRows: unknown[][]): PlanningGrilleBloc[] {
  const lignes = rawRows.map((ligne) => ligne.map((cellule) => String(cellule ?? "").trim()));
  const blocs: PlanningGrilleBloc[] = [];
  for (let index = 0; index < lignes.length; index += 1) {
    if (!lignes[index].some((cellule) => /planning\s+du\s+personnel/i.test(cellule))) continue;
    const titre = lignes[index].find((cellule) => /planning\s+du\s+personnel/i.test(cellule)) ?? "";
    const semaine = lignes[index + 1]?.find((cellule) => /semaine\s+du/i.test(cellule)) ?? "";
    const depart = lignes.findIndex((ligne, ligneIndex) => ligneIndex > index && ligne.some((cellule) => /horaire|horaires/i.test(normaliser(cellule))) && JOURS.filter((jour) => ligne.map(normaliser).includes(jour)).length >= 4);
    if (depart < 0) continue;
    const tableau: string[][] = [];
    for (let ligneIndex = depart; ligneIndex < lignes.length; ligneIndex += 1) {
      if (ligneIndex > depart && lignes[ligneIndex].some((cellule) => /planning\s+du\s+personnel/i.test(cellule))) break;
      if (!lignes[ligneIndex].some(Boolean)) {
        if (tableau.length > 1) break;
        continue;
      }
      tableau.push(lignes[ligneIndex]);
    }
    blocs.push({ titre, semaine, tableau });
  }
  return blocs;
}

/**
 * Reconstitue la grille lorsqu'un PDF conserve les positions des cellules.
 * Les PDF ne possèdent pas de vraies lignes et colonnes : on utilise donc les
 * positions X des sept jours et les positions Y des créneaux, puis on laisse
 * le lecteur texte classique prendre le relais si la structure est absente.
 */
export function extraireBlocsDepuisPdf(pages: PlanningPdfPage[]): PlanningGrilleBloc[] {
  const blocs: PlanningGrilleBloc[] = [];
  for (const page of pages) {
    const lignes = [...page.lines].sort((a, b) => b.y - a.y);
    let titre = "";
    let semaine = "";
    for (let index = 0; index < lignes.length; index += 1) {
      const texte = lignes[index].items.map((item) => item.value).join(" ").replace(/\s+/g, " ").trim();
      if (/planning\s+du\s+personnel/i.test(texte)) titre = texte;
      if (/semaine\s+du/i.test(texte)) semaine = texte;
      if (!/horaire|horaires/i.test(normaliser(texte)) || JOURS.filter((jour) => normaliser(texte).includes(jour)).length < 4) continue;

      const entete = lignes[index];
      const jours = JOURS.map((jour) => entete.items.find((item) => normaliser(item.value) === jour));
      if (jours.filter(Boolean).length < 4) continue;
      const horaireX = entete.items.find((item) => /horaire/i.test(normaliser(item.value)))?.x ?? 0;
      const roleHeader = entete.items.find((item) => normaliser(item.value) === "role");
      const creneaux: Array<{ index: number; label: string; y: number }> = [];
      for (let suivant = index + 1; suivant < lignes.length; suivant += 1) {
        // Certains PDF ajoutent des objets texte vides avant le libellé de la
        // ligne. Il faut ignorer ces objets, sinon aucun créneau n'est détecté
        // ou le premier texte de la ligne est mal interprété.
        const premier = lignes[suivant].items.find((item) => item.x <= horaireX + 80 && String(item.value ?? "").trim())?.value ?? "";
        if (trouverCreneau(premier)) creneaux.push({ index: suivant, label: premier, y: lignes[suivant].y });
        if (creneaux.length >= 5) break;
        if (lignes[suivant].items.some((item) => /planning\s+du\s+personnel/i.test(item.value))) break;
      }
      if (creneaux.length === 0) continue;
      const tableau: string[][] = [["HORAIRE", ...(roleHeader ? ["Rôle"] : []), ...JOURS]];
      for (let creneauIndex = 0; creneauIndex < creneaux.length; creneauIndex += 1) {
        const creneau = creneaux[creneauIndex];
        // Dans un PDF, l'étiquette du créneau peut être placée en bas de sa
        // cellule alors que les noms sont au-dessus. Les limites doivent donc
        // être calculées entre deux étiquettes, et non à partir de la seule
        // position de l'étiquette courante.
        const limiteHaute = creneauIndex === 0
          ? Number.POSITIVE_INFINITY
          : (creneaux[creneauIndex - 1].y + creneau.y) / 2;
        const prochainCreneau = creneaux[creneauIndex + 1];
        const prochaineSection = !prochainCreneau
          ? lignes.find((ligne) => ligne.y < creneau.y
            && ligne.items.some((item) => item.x <= horaireX + 80
              && String(item.value ?? "").trim()
              && !trouverCreneau(item.value)))
          : undefined;
        const limiteBasse = prochainCreneau
          ? (creneau.y + prochainCreneau.y) / 2
          : prochaineSection
            ? (creneau.y + prochaineSection.y) / 2
            : creneau.y - 80;
        const cellules = Array.from({ length: 7 }, () => [] as string[]);
        const roles = [] as string[];
        for (const ligne of lignes) {
          if (ligne.y > limiteHaute || ligne.y <= limiteBasse) continue;
          for (const item of ligne.items) {
            const distanceJours = jours.map((jour) => Math.abs((jour?.x ?? -10000) - item.x));
            if (roleHeader
              && Math.abs(roleHeader.x - item.x) < 80
              && Math.abs(roleHeader.x - item.x) < Math.min(...distanceJours)
              && String(item.value ?? "").trim()
              && !JOURS.includes(normaliser(item.value))
              && !trouverCreneau(item.value)) {
              roles.push(item.value.trim());
              continue;
            }
            const jourIndex = distanceJours.indexOf(Math.min(...distanceJours));
            if (jourIndex >= 0 && distanceJours[jourIndex] < 90 && !JOURS.includes(normaliser(item.value))) cellules[jourIndex].push(item.value);
          }
        }
        tableau.push([creneau.label, ...(roleHeader ? [Array.from(new Set(roles)).join("\n")] : []), ...cellules.map((cellule) => cellule.join("\n"))]);
      }
      blocs.push({ titre, semaine, tableau });
      break;
    }
  }
  return blocs;
}
