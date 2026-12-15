import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx-js-style";
import { convertirTableauExcel, extraireSectionExcel, lireClasseurExcel } from "./import-excel";

test("lecture Excel : conserve les colonnes vides et aligne les agents", () => {
  const rows = [
    ["Entreprise", "", "Agent / nom complet", "Matricule", "Poste / fonction", "Durée hebdomadaire", "Statut"],
    ["Bora Marché", "", "Ahouansou Basile", "120001", "Caissier", "40", "Actif"],
  ];
  const section = extraireSectionExcel(rows, "agents");
  assert.deepEqual(section.headers, ["Entreprise", "Colonne 2", "Agent / nom complet", "Matricule", "Poste / fonction", "Durée hebdomadaire", "Statut"]);
  assert.deepEqual(section.data[0], ["Bora Marché", "", "Ahouansou Basile", "120001", "Caissier", "40", "Actif"]);
});

test("lecture Excel : trouve les feuilles Agents et Planning même avec une ligne de titre", () => {
  const workbook = XLSX.utils.book_new();
  const agents = XLSX.utils.aoa_to_sheet([
    ["Import FIPA"],
    [],
    ["Entreprise", "Agent / nom complet", "Matricule", "Poste / fonction", "Régime / catégorie", "Durée hebdomadaire", "Statut"],
    ["Bora Marché", "Ahouansou Basile", "120001", "Caissier", "Standard", "40", "Actif"],
  ]);
  const planning = XLSX.utils.aoa_to_sheet([
    ["Planning de septembre"],
    ["Agent", "Jour", "Date", "Heure de début", "Heure de fin"],
    ["Ahouansou Basile", "Lundi", "2026-09-28", "08:00", "17:30"],
  ]);
  XLSX.utils.book_append_sheet(workbook, agents, "Personnel");
  XLSX.utils.book_append_sheet(workbook, planning, "Horaires");
  const buffer = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
  const feuilles = lireClasseurExcel(buffer);
  const feuilleAgents = feuilles.find((feuille) => feuille.agents.data.length > 0);
  const feuillePlanning = feuilles.find((feuille) => feuille.planning.data.length > 0);
  assert.equal(feuilleAgents?.agents.data.length, 1);
  assert.equal(feuilleAgents?.agents.data[0]?.[1], "Ahouansou Basile");
  assert.equal(feuillePlanning?.planning.data.length, 1);
  assert.equal(feuillePlanning?.planning.data[0]?.[2], "2026-09-28");
});

test("lecture Excel : un classeur vide ne produit pas de ligne fantôme", () => {
  assert.deepEqual(convertirTableauExcel([[""], ["", ""]]), { headers: ["Contenu"], data: [] });
});
