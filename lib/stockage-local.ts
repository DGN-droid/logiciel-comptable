"use client";

const DATABASE_NAME = "fipa-stockage-local";
const STORE_NAME = "dossiers";
const HANDLE_KEY = "stockage-principal";
const DEFAULT_FOLDER_NAME = "la fipa_stock_fich";

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options?: { mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandle>;
};

type PermissionHandle = FileSystemDirectoryHandle & {
  queryPermission?: (descriptor?: { mode?: "read" | "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: "read" | "readwrite" }) => Promise<PermissionState>;
};

export type StockageLocalEtat = "non_configure" | "configure" | "non_supporte";

function nomDossierValide(nom: string) {
  return nom.replace(/[<>:"/\\|?*\u0000-\u001F]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

function stockagePrisEnCharge() {
  return typeof window !== "undefined" && typeof (window as DirectoryPickerWindow).showDirectoryPicker === "function";
}

function ouvrirBase(): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Le stockage local n'est pas disponible."));
  });
}

async function lireHandle(): Promise<FileSystemDirectoryHandle | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await ouvrirBase();
  return new Promise<FileSystemDirectoryHandle | null>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(HANDLE_KEY);
    request.onsuccess = () => resolve((request.result as FileSystemDirectoryHandle | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error("Le dossier local n'a pas pu être retrouvé."));
  }).finally(() => db.close());
}

async function enregistrerHandle(handle: FileSystemDirectoryHandle) {
  const db = await ouvrirBase();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).put(handle, HANDLE_KEY);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error("Le dossier local n'a pas pu être mémorisé."));
  }).finally(() => db.close());
}

async function verifierPermission(handle: FileSystemDirectoryHandle, demander: boolean) {
  const permissionHandle = handle as PermissionHandle;
  const descriptor = { mode: "readwrite" as const };
  const permission = await permissionHandle.queryPermission?.(descriptor);
  if (permission === "granted") return true;
  if (!demander || !permissionHandle.requestPermission) return false;
  return (await permissionHandle.requestPermission(descriptor)) === "granted";
}

export async function obtenirEtatStockageLocal(): Promise<StockageLocalEtat> {
  if (!stockagePrisEnCharge()) return "non_supporte";
  try {
    const handle = await lireHandle();
    if (!handle) return "non_configure";
    return (await verifierPermission(handle, false)) ? "configure" : "non_configure";
  } catch {
    return "non_configure";
  }
}

export async function configurerStockageLocal(nomSouhaite = DEFAULT_FOLDER_NAME) {
  if (!stockagePrisEnCharge()) {
    throw new Error("Votre navigateur ne permet pas l'accès direct à un dossier. Utilisez Chrome ou Edge en HTTPS ou sur localhost.");
  }
  const nom = nomDossierValide(nomSouhaite) || DEFAULT_FOLDER_NAME;
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
  if (!picker) throw new Error("La sélection d'un dossier n'est pas disponible dans ce navigateur.");
  const parent = await picker({ mode: "readwrite" });
  const dossier = parent.name === nom ? parent : await parent.getDirectoryHandle(nom, { create: true });
  await enregistrerHandle(dossier);
  return dossier.name;
}

function nomFichierValide(nom: string) {
  return nom.replace(/[<>:"/\\|?*\u0000-\u001F]/g, "_").trim().slice(0, 180) || "fichier";
}

export async function enregistrerFichierDansDossierLocal(contenu: Blob, nomFichier: string) {
  try {
    const handle = await lireHandle();
    if (!handle || !(await verifierPermission(handle, false))) return false;
    const fichier = await handle.getFileHandle(nomFichierValide(nomFichier), { create: true });
    const flux = await fichier.createWritable();
    await flux.write(contenu);
    await flux.close();
    return true;
  } catch {
    return false;
  }
}

export async function sauvegarderFichierImporteLocalement(fichier: Blob & { name?: string }) {
  return enregistrerFichierDansDossierLocal(fichier, fichier.name ?? "fichier-importé");
}

export const NOM_DOSSIER_STOCKAGE_LOCAL = DEFAULT_FOLDER_NAME;
