export interface ReglesMajoration {
  seuilHeuresTranche1JourOuvre: number;
  tauxJourOuvreTranche1: number;
  tauxJourOuvreTranche2: number;
  tauxNuitOuvre: number;
  tauxJourFerie: number;
  tauxNuitFerie: number;
  libelleVersion: string;
  dateEffet: string;
}

function dateLocaleAujourdHuiISO() {
  const maintenant = new Date();
  return [
    String(maintenant.getFullYear()).padStart(4, "0"),
    String(maintenant.getMonth() + 1).padStart(2, "0"),
    String(maintenant.getDate()).padStart(2, "0"),
  ].join("-");
}

export const REGLES_MAJORATION_PAR_DEFAUT: ReglesMajoration = {
  seuilHeuresTranche1JourOuvre: 8,
  tauxJourOuvreTranche1: 12,
  tauxJourOuvreTranche2: 35,
  tauxNuitOuvre: 50,
  tauxJourFerie: 50,
  tauxNuitFerie: 100,
  libelleVersion: "R-STANDARD-V1",
  dateEffet: dateLocaleAujourdHuiISO(),
};
