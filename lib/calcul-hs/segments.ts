import { CategorieHeure, OrigineHeure } from "./types";

export function libelleOrigineHeure(origine: OrigineHeure): string {
  switch (origine) {
    case "dimanche":
      return "Dimanche";
    case "ferie_declare":
      return "Férié déclaré par le gouvernement";
    case "ferie_calendrier":
      return "Férié du calendrier non déclaré";
    case "ouvre":
      return "Jour ouvré";
  }
}

export function libelleCategorieHeure(categorie: CategorieHeure): string {
  switch (categorie) {
    case "jourOuvre":
      return "Jour ouvré";
    case "nuitOuvre":
      return "Nuit ouvrée";
    case "jourFerie":
      return "Dimanche / férié — jour";
    case "nuitFerie":
      return "Dimanche / férié — nuit";
  }
}

