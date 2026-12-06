import type { ExcelCell } from "@/lib/export-excel";

export type TypeExportHistorique = "decompte" | "bilan-detaille" | "bilan-bref" | "paie";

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
}: {
  fileName: string;
  exportType: TypeExportHistorique;
  periodLabel?: string;
  fileSizeBytes: number;
  apercu?: ApercuExport[];
}) {
  try {
    await fetch("/api/historique", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fileName, exportType, periodLabel, fileSizeBytes, apercu }),
    });
  } catch {
    // L'export local doit rester disponible même si l'historique est momentanément indisponible.
  }
}
