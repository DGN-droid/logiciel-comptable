"use client";

export async function envoyerFichierVersNeon(
  fichier: Blob,
  {
    fileName,
    companyId,
    category,
  }: {
    fileName: string;
    companyId?: string;
    category?: "imports" | "exports" | "bilans" | "paie" | "autres";
  },
) {
  const mimeType = fichier.type || "application/octet-stream";
  const preparation = await fetch("/api/fichiers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName, mimeType, fileSizeBytes: fichier.size, companyId, category }),
  });
  const preparationPayload = await preparation.json().catch(() => ({}));
  if (!preparation.ok) throw new Error(preparationPayload.error || "Le stockage du fichier n'est pas disponible.");

  const upload = await fetch(String(preparationPayload.uploadUrl), {
    method: "PUT",
    headers: { "Content-Type": mimeType },
    body: fichier,
  });
  if (!upload.ok) throw new Error("Le fichier n'a pas pu être envoyé vers le stockage.");

  const confirmation = await fetch("/api/fichiers", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileId: preparationPayload.fileId }),
  });
  const confirmationPayload = await confirmation.json().catch(() => ({}));
  if (!confirmation.ok) throw new Error(confirmationPayload.error || "Le fichier n'a pas pu être confirmé.");
  return { fileId: String(preparationPayload.fileId), objectKey: String(preparationPayload.objectKey) };
}
