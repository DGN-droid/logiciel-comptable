export type TypeExportHistorique = "decompte" | "bilan-detaille" | "bilan-bref" | "paie";

export async function enregistrerExportHistorique({
  fileName,
  exportType,
  periodLabel,
  fileSizeBytes,
}: {
  fileName: string;
  exportType: TypeExportHistorique;
  periodLabel?: string;
  fileSizeBytes: number;
}) {
  try {
    await fetch("/api/historique", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fileName, exportType, periodLabel, fileSizeBytes }),
    });
  } catch {
    // L'export local doit rester disponible même si l'historique est momentanément indisponible.
  }
}
