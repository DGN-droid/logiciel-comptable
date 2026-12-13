const fichiersGeneres = new Map<string, Blob>();
const entreprisesDesFichiers = new Map<string, string | undefined>();

export function memoriserFichierGenere(nomFichier: string, fichier: Blob) {
  fichiersGeneres.set(nomFichier, fichier);
}

export function recupererFichierGenere(nomFichier: string) {
  const fichier = fichiersGeneres.get(nomFichier);
  fichiersGeneres.delete(nomFichier);
  return fichier;
}

export function memoriserEntreprisePourFichier(nomFichier: string, entrepriseId?: string) {
  entreprisesDesFichiers.set(nomFichier, entrepriseId);
}

export function recupererEntreprisePourFichier(nomFichier: string) {
  const entrepriseId = entreprisesDesFichiers.get(nomFichier);
  entreprisesDesFichiers.delete(nomFichier);
  return entrepriseId;
}
