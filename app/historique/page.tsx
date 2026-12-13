"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { Archive, Database, ExternalLink, Eye, FileSpreadsheet, RefreshCw } from "lucide-react";
import ModalApercuExport, { type ApercuFeuille } from "@/components/ModalApercuExport";
import InlineLoadingAnimation from "@/components/InlineLoadingAnimation";

interface HistoryEntry {
  id: string;
  userName: string | null;
  fileName: string;
  exportType: string;
  periodLabel: string | null;
  fileSizeBytes: number;
  previewAvailable: boolean;
  fileId: string | null;
  fileAvailable: boolean;
  createdAt: string;
}

interface HistoryResponse {
  entries: HistoryEntry[];
  scope: "plateforme" | "entreprises_creees";
  storage: { databaseBytes: number; historyBytes: number; limitBytes: number; percent: number };
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} Go`;
}

function formatType(type: string) {
  return { decompte: "Décompte Excel", "bilan-detaille": "Bilan détaillé", "bilan-mensuel": "Bilan mensuel", "bilan-bref": "Bilan mensuel", paie: "Paie CSV", "import-export": "Import / Export" }[type] ?? "Export";
}

function storageLevel(percent: number) {
  if (percent >= 80) return { label: "Critique", badge: "bg-red-50 text-red-700", bar: "bg-red-500" };
  if (percent >= 50) return { label: "Niveau moyen", badge: "bg-orange-50 text-orange-700", bar: "bg-orange-500" };
  return { label: "Bon niveau", badge: "bg-emerald-50 text-[#1c6943]", bar: "bg-[#1c6943]" };
}

export default function HistoriquePage() {
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ fileName: string; feuilles: ApercuFeuille[] } | null>(null);

  const loadHistory = async () => {
    setIsLoading(true); setError("");
    try {
      const response = await fetch("/api/historique");
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Historique indisponible.");
      setData(payload as HistoryResponse);
    } catch (loadError) {
      const isNetworkError = loadError instanceof TypeError && /fetch|network/i.test(loadError.message);
      setError(isNetworkError ? "Cet espace nécessite le rétablissement de la connexion internet." : loadError instanceof Error ? loadError.message : "Historique indisponible.");
    } finally { setIsLoading(false); }
  };

  useEffect(() => { const timer = window.setTimeout(() => void loadHistory(), 0); return () => window.clearTimeout(timer); }, []);

  const level = storageLevel(data?.storage.percent ?? 0);
  const groupedEntries = useMemo(() => {
    const groups = new Map<string, HistoryEntry[]>();
    for (const entry of data?.entries ?? []) {
      const period = entry.periodLabel || "Période non précisée";
      groups.set(period, [...(groups.get(period) ?? []), entry]);
    }
    return Array.from(groups.entries()).map(([period, entries]) => ({ period, entries }));
  }, [data?.entries]);

  const openPreview = async (entry: HistoryEntry) => {
    setError("");
    try {
      const response = await fetch(`/api/historique?id=${encodeURIComponent(entry.id)}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Aperçu indisponible.");
      if (!payload.apercu) throw new Error("Cet export ne possède pas d’aperçu en ligne.");
      setPreview({ fileName: entry.fileName, feuilles: payload.apercu as ApercuFeuille[] });
    } catch (previewError) {
      setError(previewError instanceof Error ? previewError.message : "Aperçu indisponible.");
    }
  };

  const openStoredFile = async (fileId: string) => {
    try {
      const response = await fetch(`/api/fichiers?id=${encodeURIComponent(fileId)}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Fichier indisponible.");
      window.open(payload.url, "_blank", "noopener,noreferrer");
    } catch (openError) { setError(openError instanceof Error ? openError.message : "Fichier indisponible."); }
  };

  return <div className="mx-auto flex w-full max-w-[1500px] flex-col space-y-8 p-8">
    <header className="flex flex-col gap-4 border-b border-gray-200/60 pb-6 md:flex-row md:items-center md:justify-between"><div><div className="flex items-center gap-2 text-[#264387]"><Archive className="h-7 w-7 text-[#1c6943]" /><h1 className="text-2xl font-bold tracking-tight">Historique des exports</h1></div><p className="mt-1 text-sm font-medium text-gray-600">{data?.scope === "plateforme" ? "Historique de toute la plateforme." : "Historique des entreprises que vous avez créées."}</p></div><button type="button" onClick={() => void loadHistory()} className="inline-flex items-center justify-center gap-2 self-end rounded-2xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-[#264387] hover:bg-gray-50"><RefreshCw className="h-4 w-4" />Actualiser</button></header>
    {data && <section className="grid gap-5 md:grid-cols-3"><article className="rounded-[28px] border border-gray-100 bg-white p-5 shadow-sm"><p className="text-xs font-bold uppercase tracking-wider text-gray-500">Fichiers référencés</p><p className="mt-2 text-3xl font-bold text-[#264387]">{data.entries.length}</p><p className="mt-1 text-sm text-gray-500">{data.scope === "plateforme" ? "Toutes les entreprises" : "Vos entreprises"}</p></article><article className="rounded-[28px] border border-gray-100 bg-white p-5 shadow-sm"><p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-500"><Database className="h-4 w-4" />Base utilisée</p><div className="mt-2 flex items-center gap-3"><p className="text-3xl font-bold text-[#1c6943]">{data.storage.percent.toFixed(1)} %</p><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${level.badge}`}>{level.label}</span></div><div className="mt-3 h-2.5 overflow-hidden rounded-full bg-gray-100"><div className={`h-full rounded-full ${level.bar}`} style={{ width: `${Math.min(100, data.storage.percent)}%` }} /></div><p className="mt-2 text-sm text-gray-500">{formatBytes(data.storage.databaseBytes)} sur {formatBytes(data.storage.limitBytes)}</p></article><article className="rounded-[28px] border border-gray-100 bg-white p-5 shadow-sm"><p className="text-xs font-bold uppercase tracking-wider text-gray-500">Métadonnées exports</p><p className="mt-2 text-3xl font-bold text-[#264387]">{formatBytes(data.storage.historyBytes)}</p><p className="mt-1 text-sm text-gray-500">Consultation sans téléchargement</p></article></section>}
    {error && <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-700">{error}</div>}
    <section className="overflow-hidden rounded-[28px] border border-gray-100 bg-white shadow-sm"><div className="border-b border-gray-100 px-6 py-5"><h2 className="font-semibold text-gray-900">Fichiers générés</h2><p className="mt-1 text-xs text-gray-500">Les utilisateurs voient leurs entreprises créées ; l’administrateur autorisé peut voir toute la plateforme.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[900px] border-collapse text-left text-sm"><thead><tr className="bg-gray-50 text-[11px] font-bold uppercase tracking-wider text-gray-500"><th className="px-6 py-4">Fichier</th><th className="px-4 py-4">Type</th><th className="px-4 py-4">Période</th><th className="px-4 py-4">Utilisateur</th><th className="px-4 py-4">Date</th><th className="px-4 py-4">Taille</th><th className="px-6 py-4 text-right">Action</th></tr></thead><tbody className="divide-y divide-gray-100">{isLoading && <tr><td colSpan={7} className="px-6 py-12 text-center text-gray-500"><span className="inline-flex items-center gap-2">Chargement de l’historique…<InlineLoadingAnimation kind="history" /></span></td></tr>}{!isLoading && data?.entries.length === 0 && <tr><td colSpan={7} className="px-6 py-12 text-center text-gray-500">Aucun export enregistré pour le moment.</td></tr>}{groupedEntries.map((group) => <Fragment key={group.period}><tr><td colSpan={7} className="bg-[#f4f7fb] px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#264387]">{group.period}</td></tr>{group.entries.map((entry) => <tr key={entry.id} className="fipa-list-row"><td className="px-6 py-4 font-semibold text-gray-900"><span className="flex items-center gap-2"><FileSpreadsheet className="h-4 w-4 text-[#1c6943]" />{entry.fileName}</span></td><td className="px-4 py-4 text-gray-600">{formatType(entry.exportType)}</td><td className="px-4 py-4 text-gray-600">{entry.periodLabel ?? "—"}</td><td className="px-4 py-4 text-gray-600">{entry.userName ?? "Utilisateur"}</td><td className="px-4 py-4 text-gray-600">{new Date(entry.createdAt).toLocaleString("fr-FR")}</td><td className="px-4 py-4 text-gray-600">{formatBytes(entry.fileSizeBytes)}</td><td className="px-6 py-4 text-right">{entry.previewAvailable && <button type="button" onClick={() => void openPreview(entry)} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#264387] hover:bg-blue-50" title="Consulter sans télécharger"><Eye className="h-4 w-4" />Consulter</button>}</td></tr>)}</Fragment>)}</tbody></table></div></section>
    {data?.entries.some((entry) => entry.fileAvailable && entry.fileId) && <section className="rounded-[28px] border border-emerald-100 bg-emerald-50/40 p-5 shadow-sm"><h2 className="font-semibold text-[#1c6943]">Fichiers stockés</h2><div className="mt-3 flex flex-wrap gap-2">{data.entries.filter((entry) => entry.fileAvailable && entry.fileId).map((entry) => <button key={entry.id} type="button" onClick={() => void openStoredFile(entry.fileId as string)} className="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-[#1c6943] shadow-sm hover:bg-emerald-100"><ExternalLink className="h-4 w-4" />Ouvrir {entry.fileName}</button>)}</div></section>}
    {preview && <ModalApercuExport fileName={preview.fileName} feuilles={preview.feuilles} onClose={() => setPreview(null)} />}
  </div>;
}
