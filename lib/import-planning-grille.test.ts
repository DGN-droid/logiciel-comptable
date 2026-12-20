import test from "node:test";
import assert from "node:assert/strict";
import { lirePlanningGrille } from "./import-planning-grille";

test("lit une grille PDMA et transforme chaque case en créneau", () => {
  const resultat = lirePlanningGrille([
    {
      titre: "PLANNING DU PERSONNEL DE PDMA : Commerce",
      semaine: "SEMAINE DU LUNDI 02 NOVEMBRE 2026 AU DIMANCHE 08 NOVEMBRE 2026",
      tableau: [
        ["HORAIRE", "LUNDI", "MARDI", "MERCREDI", "JEUDI", "VENDREDI", "SAMEDI", "DIMANCHE"],
        ["08H-15H", "CHANTAL\nVICTOIRE", "", "", "", "", "", ""],
        ["22H-08H", "RAISSA", "", "", "", "", "", ""],
        ["JOUR DE REPOS", "DORIS", "", "", "", "", "", ""],
      ],
    },
  ]);

  assert.equal(resultat.detecte, true);
  assert.equal(resultat.entreprise, "PDMA");
  assert.equal(resultat.secteurActivite, "Commerce");
  assert.deepEqual(resultat.agents.map((agent) => agent.nomComplet), ["CHANTAL", "VICTOIRE", "RAISSA"]);
  assert.deepEqual(resultat.headers, ["HORAIRE", "LUNDI", "MARDI", "MERCREDI", "JEUDI", "VENDREDI", "SAMEDI", "DIMANCHE"]);
  assert.deepEqual(resultat.rows[0], ["08H-15H", "CHANTAL\nVICTOIRE", "", "", "", "", "", ""]);
  assert.deepEqual(resultat.agentRows[0], ["PDMA", "CHANTAL", "", "2026-11-02 08:00-15:00"]);
  assert.equal(resultat.plannings.length, 3);
  assert.deepEqual(resultat.plannings[0], {
    agentNomComplet: "CHANTAL",
    date: "2026-11-02",
    heureDebut: "08:00",
    heureFin: "15:00",
    entrepriseNom: "PDMA",
  });
  assert.deepEqual(resultat.plannings[2], {
    agentNomComplet: "RAISSA",
    date: "2026-11-02",
    heureDebut: "22:00",
    heureFin: "08:00",
    entrepriseNom: "PDMA",
  });
});

test("ignore les colonnes hors planning dans l'aperçu canonique", () => {
  const resultat = lirePlanningGrille([{
    titre: "PLANNING DU PERSONNEL",
    semaine: "SEMAINE DU LUNDI 02 NOVEMBRE 2026 AU DIMANCHE 08 NOVEMBRE 2026",
    tableau: [
      ["HORAIRE", "LUNDI", "MARDI", "MERCREDI", "JEUDI", "VENDREDI", "SAMEDI", "DIMANCHE", "SERVICE"],
      ["08H-15H", "CHANTAL", "", "", "", "", "", "", "Caisse"],
    ],
  }]);

  assert.equal(resultat.headers.at(-1), "SERVICE");
  assert.equal(resultat.rows[0]?.at(-1), "Caisse");
});

test("reconnaît la colonne Rôle lorsqu'elle est ajoutée à la grille", () => {
  const resultat = lirePlanningGrille([{
    titre: "PLANNING DU PERSONNEL DE PDMA : Commerce",
    semaine: "SEMAINE DU LUNDI 02 NOVEMBRE 2026 AU DIMANCHE 08 NOVEMBRE 2026",
    tableau: [
      ["HORAIRE", "RÔLE", "LUNDI", "MARDI", "MERCREDI", "JEUDI", "VENDREDI", "SAMEDI", "DIMANCHE"],
      ["08H-15H", "Vendeur", "CHANTAL", "", "", "", "", "", ""],
    ],
  }]);

  assert.equal(resultat.agents[0]?.role, "Vendeur");
  assert.deepEqual(resultat.agentRows[0], ["PDMA", "CHANTAL", "Vendeur", "2026-11-02 08:00-15:00"]);
  assert.equal(resultat.headers[1], "RÔLE");
});
