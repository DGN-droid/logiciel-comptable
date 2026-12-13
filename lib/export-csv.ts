import { enregistrerFichierDansDossierLocal } from "@/lib/stockage-local";
import { memoriserFichierGenere } from "@/lib/fichiers-generes";

export function telechargerCSV(nomFichier: string, lignes: string[][], onFichierGenere?: (fichier: Blob) => void): number {
  const contenu = "\uFEFF" + lignes
    .map((ligne) => ligne.map((cellule) => `"${String(cellule).replaceAll('"', '""')}"`).join(";"))
    .join("\r\n");
  const blob = new Blob([contenu], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = nomFichier;
  lien.click();
  URL.revokeObjectURL(url);
  memoriserFichierGenere(nomFichier, blob);
  onFichierGenere?.(blob);
  void enregistrerFichierDansDossierLocal(blob, nomFichier);
  return blob.size;
}
