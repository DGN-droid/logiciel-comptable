"use client";

export interface ImportCompanySummary {
  companyKey: string;
  companyName: string;
  sector: string;
  detectedAgents: number;
  detectedPlannings: number;
}

export interface ImportErrorSummary {
  rowNumber?: number;
  sourceSheet?: string;
  columnName?: string;
  errorCode: string;
  errorMessage: string;
  rawValue?: string;
  severity?: "info" | "warning" | "error";
}

export interface ImportProgressUpdate {
  status?: "queued" | "reading" | "analyzing" | "ready" | "confirmed" | "completed" | "failed" | "cancelled";
  progressPercent?: number;
  totalRows?: number;
  validRows?: number;
  invalidRows?: number;
  detectedCompanies?: number;
  detectedAgents?: number;
  detectedPlannings?: number;
  errorMessage?: string;
  companies?: ImportCompanySummary[];
  errors?: ImportErrorSummary[];
  eventType?: string;
  eventMessage?: string;
}

export interface ImportHistoryItem {
  id: string;
  userId: string;
  fileName: string;
  fileFormat: string;
  fileSizeBytes: number;
  status: string;
  progressPercent: number;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  detectedCompanies: number;
  detectedAgents: number;
  detectedPlannings: number;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
}

async function empreinteFichier(fichier: Blob) {
  // Les très gros fichiers sont suivis sans être relus une seconde fois en
  // mémoire. Les imports courants bénéficient tout de même de l'anti-doublon.
  if (fichier.size > 50 * 1024 * 1024 || !globalThis.crypto?.subtle) return undefined;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", await fichier.arrayBuffer());
  return Array.from(new Uint8Array(digest)).map((octet) => octet.toString(16).padStart(2, "0")).join("");
}

async function lireReponse(response: Response) {
  const payload = await response.json().catch(() => ({})) as { importId?: string; duplicateOf?: string | null; error?: string };
  if (!response.ok) throw new Error(payload.error || "Le suivi de l’import n’est pas disponible.");
  return payload;
}

export async function demarrerImport(fichier: Blob & { name?: string }) {
  const fileSha256 = await empreinteFichier(fichier);
  const response = await fetch("/api/imports", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fileName: fichier.name ?? "fichier-importé",
      fileFormat: (fichier.name?.split(".").pop() ?? "inconnu").toLowerCase(),
      fileSizeBytes: fichier.size,
      fileSha256,
    }),
  });
  const payload = await lireReponse(response);
  return { id: String(payload.importId), duplicateOf: payload.duplicateOf ?? null };
}

export async function lireHistoriqueImports() {
  const response = await fetch("/api/imports", { cache: "no-store" });
  const payload = await response.json().catch(() => ({})) as { imports?: ImportHistoryItem[]; error?: string };
  if (!response.ok) throw new Error(payload.error || "L’historique des imports n’est pas disponible.");
  return Array.isArray(payload.imports) ? payload.imports : [];
}

export async function mettreAJourImport(importId: string, update: ImportProgressUpdate) {
  const response = await fetch("/api/imports", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ importId, ...update }),
  });
  await lireReponse(response);
}
