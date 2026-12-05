"use client";

import { useEffect, useMemo, useState } from "react";
import { Archive, Database, FileSpreadsheet, RefreshCw, Trash2 } from "lucide-react";

interface HistoryEntry {
  id: string;
  userName: string | null;
  fileName: string;
  exportType: string;
  periodLabel: string | null;
  fileSizeBytes: number;
  createdAt: string;
}

interface HistoryResponse {
  entries: HistoryEntry[];
  role: "admin" | "user";
  canDeleteHistory: boolean;
  storage: {
    databaseBytes: number;
    historyBytes: number;
    limitBytes: number;
    percent: number;
  };
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} Go`;
}

function formatType(type: string) {
  return {
    decompte: "Décompte Excel",
    "bilan-detaille": "Bilan détaillé",
    "bilan-bref": "Bilan bref",
    paie: "Paie CSV",
  }[type] ?? "Export";
}

export default function HistoriquePage() {
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const loadHistory = async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await fetch("/api/historique");
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Historique indisponible.");
      setData(payload as HistoryResponse);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Historique indisponible.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => void loadHistory(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const storageWarning = useMemo(() => (data?.storage.percent ?? 0) >= 50, [data]);

  const removeEntry = async (id: string) => {
    if (!window.confirm("Supprimer cette entrée de l’historique ?")) return;
    const response = await fetch(`/api/historique?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (response.ok) {
      await loadHistory();
    } else {
      setError("Cette entrée n'a pas pu être supprimée.");
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-[1500px] flex-col space-y-8 p-8">
      <header className="flex flex-col gap-4 border-b border-gray-200/60 pb-6 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[#264387]">
            <Archive className="h-7 w-7 text-[#1c6943]" />
            <h1 className="text-2xl font-bold tracking-tight">Historique des exports</h1>
          </div>
          <p className="mt-1 text-sm font-medium text-gray-600">
            Retrouvez les bilans et fichiers générés depuis la plateforme.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHistory()}
          className="inline-flex items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-[#264387] shadow-sm hover:bg-gray-50"
        >
          <RefreshCw className="h-4 w-4" /> Actualiser
        </button>
      </header>

      {data && (
        <section className="grid gap-5 md:grid-cols-3">
          <article className="fipa-card-enter rounded-[28px] border border-gray-100 bg-white p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wider text-gray-500">Fichiers référencés</p>
            <p className="mt-2 text-3xl font-bold text-[#264387]">{data.entries.length}</p>
            <p className="mt-1 text-sm text-gray-500">Dans votre historique{data.role === "admin" ? " global" : " personnel"}</p>
          </article>
          <article className="fipa-card-enter rounded-[28px] border border-gray-100 bg-white p-5 shadow-sm">
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-500"><Database className="h-4 w-4" /> Base utilisée</p>
            <p className="mt-2 text-3xl font-bold text-[#1c6943]">{data.storage.percent.toFixed(1)} %</p>
            <p className="mt-1 text-sm text-gray-500">{formatBytes(data.storage.databaseBytes)} sur {formatBytes(data.storage.limitBytes)}</p>
          </article>
          <article className="fipa-card-enter rounded-[28px] border border-gray-100 bg-white p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wider text-gray-500">Métadonnées exports</p>
            <p className="mt-2 text-3xl font-bold text-[#264387]">{formatBytes(data.storage.historyBytes)}</p>
            <p className="mt-1 text-sm text-gray-500">Les fichiers téléchargés restent sur votre ordinateur</p>
          </article>
        </section>
      )}

      {storageWarning && data && (
        <div className="rounded-2xl border border-orange-200 bg-orange-50 px-5 py-4 text-sm font-medium text-orange-900">
          La base de données a dépassé 50 % du seuil de stockage configuré. Pensez à archiver ou supprimer les anciennes données si nécessaire.
        </div>
      )}

      {error && <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-700">{error}</div>}

      <section className="overflow-hidden rounded-[28px] border border-gray-100 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-5">
          <div>
            <h2 className="font-semibold text-gray-900">Fichiers générés</h2>
            <p className="mt-1 text-xs text-gray-500">Supprimer une ligne retire uniquement sa trace dans l’application, pas un fichier déjà téléchargé.</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-gray-50 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                <th className="px-6 py-4">Fichier</th>
                <th className="px-4 py-4">Type</th>
                <th className="px-4 py-4">Période</th>
                {data?.role === "admin" && <th className="px-4 py-4">Utilisateur</th>}
                <th className="px-4 py-4">Date</th>
                <th className="px-4 py-4">Taille</th>
                <th className="px-6 py-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading && <tr><td colSpan={data?.role === "admin" ? 7 : 6} className="px-6 py-12 text-center text-gray-500">Chargement de l’historique…</td></tr>}
              {!isLoading && data?.entries.length === 0 && <tr><td colSpan={data?.role === "admin" ? 7 : 6} className="px-6 py-12 text-center text-gray-500">Aucun export enregistré pour le moment.</td></tr>}
              {data?.entries.map((entry) => (
                <tr key={entry.id} className="fipa-list-row">
                  <td className="px-6 py-4 font-semibold text-gray-900"><span className="flex items-center gap-2"><FileSpreadsheet className="h-4 w-4 text-[#1c6943]" />{entry.fileName}</span></td>
                  <td className="px-4 py-4 text-gray-600">{formatType(entry.exportType)}</td>
                  <td className="px-4 py-4 text-gray-600">{entry.periodLabel ?? "—"}</td>
                  {data.role === "admin" && <td className="px-4 py-4 text-gray-600">{entry.userName ?? "Utilisateur"}</td>}
                  <td className="px-4 py-4 text-gray-600">{new Date(entry.createdAt).toLocaleString("fr-FR")}</td>
                  <td className="px-4 py-4 text-gray-600">{formatBytes(entry.fileSizeBytes)}</td>
                  <td className="px-6 py-4 text-right">{data.canDeleteHistory ? <button type="button" onClick={() => void removeEntry(entry.id)} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50" title="Supprimer de l’historique"><Trash2 className="h-4 w-4" />Supprimer</button> : <span className="text-xs text-gray-400">Lecture seule</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
