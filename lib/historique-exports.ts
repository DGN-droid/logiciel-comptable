import type { ExcelCell } from "@/lib/export-excel";
import { envoyerFichierVersNeon } from "@/lib/fichiers-client";
import { recupererEntreprisePourFichier, recupererFichierGenere } from "@/lib/fichiers-generes";

export type TypeExportHistorique = "decompte" | "bilan-detaille" | "bilan-mensuel" | "bilan-bref" | "paie" | "import-export";

export interface ApercuExport {
  nom: string;
  lignes: ExcelCell[][];
}

export async function enregistrerExportHistorique({
  fileName,
  exportType,
  periodLabel,
  fileSizeBytes,
  apercu,
  fichier,
  entrepriseId,
}: {
  fileName: string;
  exportType: TypeExportHistorique;
  periodLabel?: string;
  fileSizeBytes: number;
  apercu?: ApercuExport[];
  fichier?: Blob;
  entrepriseId?: string;
}) {
  try {
    let fileId: string | undefined;
    const fichierAStocker = fichier ?? recupererFichierGenere(fileName);
    const entreprisePourFichier = entrepriseId ?? recupererEntreprisePourFichier(fileName);
    if (fichierAStocker) {
      const stored = await envoyerFichierVersNeon(fichierAStocker, {
        fileName,
        companyId: entreprisePourFichier,
        category: exportType === "import-export" ? "exports" : exportType === "paie" ? "paie" : "bilans",
      });
      fileId = stored.fileId;
    }
    await fetch("/api/historique", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fileName, exportType, periodLabel, fileSizeBytes, apercu, fileId, entrepriseId }),
    });
  } catch {
    // L'export local doit rester disponible même si l'historique est momentanément indisponible.
  }
}
