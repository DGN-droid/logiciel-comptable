"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { Archive, Database, Eye, FileSpreadsheet, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import ModalApercuExport, { type ApercuFeuille } from "@/components/ModalApercuExport";
import ConfirmDialog from "@/components/ConfirmDialog";
import { useDonnees } from "@/contexts/DonneesContext";

interface HistoryEntry {
  id: string;
  userName: string | null;
  fileName: string;
  exportType: string;
  periodLabel: string | null;
  fileSizeBytes: number;
  previewAvailable: boolean;
  createdAt: string;
  deletedAt?: string | null;
  trashExpiresAt?: string | null;
  deletedBy?: string | null;
}

interface PreviewResponse {
  entry: HistoryEntry;
  apercu: ApercuFeuille[] | null;
}

interface HistoryResponse {
  entries: HistoryEntry[];
  trashEntries: HistoryEntry[];
  trashCount: number;
  trashAvailable: boolean;
  role: "admin" | "user";
  canDeleteHistory: boolean;
  storage: {
    databaseBytes: number;
    historyBytes: number;
    limitBytes: number;
    percent: number;
  };
  cleanup?: {
    cutoff: string;
    count: number;
    estimatedBytes: number;
    entries: Array<{ id: string; fileName: string; exportType: string; periodLabel: string | null; fileSizeBytes: number; createdAt: string }>;
  };
}

interface ConfirmationState {
  title: string;
  message: string;
  confirmLabel: string;
  action: "trash" | "restore" | "permanent";
  id: string;
  allowPermanent?: boolean;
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

function storageLevel(percent: number) {
  if (percent >= 80) return { label: "Critique", badge: "bg-red-50 text-red-700", bar: "bg-red-500" };
  if (percent >= 50) return { label: "Niveau moyen", badge: "bg-orange-50 text-orange-700", bar: "bg-orange-500" };
  return { label: "Bon niveau", badge: "bg-emerald-50 text-[#1c6943]", bar: "bg-[#1c6943]" };
}

export default function HistoriquePage() {
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmationState | null>(null);
  const [showTrash, setShowTrash] = useState(false);
  const [permanentDelete, setPermanentDelete] = useState(false);
  const { notifier } = useDonnees();

  const loadHistory = async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await fetch("/api/historique");
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Historique indisponible.");
      setData(payload as HistoryResponse);
    } catch (loadError) {
      const isNetworkError = loadError instanceof TypeError && /fetch|network/i.test(loadError.message);
      setError(isNetworkError ? "Cet espace nécessite le rétablissement de la connexion internet." : loadError instanceof Error ? loadError.message : "Historique indisponible.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => void loadHistory(), 0);
    const refreshTimer = window.setInterval(() => void loadHistory(), 30_000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(refreshTimer);
    };
  }, []);

  const storageWarning = useMemo(() => (data?.storage.percent ?? 0) >= 50, [data]);

  const removeEntry = async (id: string, permanently = false) => {
    const response = permanently
      ? await fetch("/api/historique", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, action: "permanent" }),
        })
      : await fetch(`/api/historique?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (response.ok) {
      notifier(permanently ? "Fichier supprimé définitivement." : "Fichier déplacé vers la corbeille pour 30 jours.", "success");
      await loadHistory();
    } else {
      const payload = await response.json().catch(() => null);
      setError(payload?.error || "Cette entrée n'a pas pu être supprimée.");
    }
  };

  const requestDelete = (entry: HistoryEntry) => {
    setPermanentDelete(false);
    setConfirmation({
      id: entry.id,
      action: "trash",
      title: "Envoyer ce fichier dans la corbeille ?",
      message: `« ${entry.fileName} » sera conservé dans la corbeille pendant 30 jours avant suppression automatique.`,
      confirmLabel: "Envoyer à la corbeille",
      allowPermanent: true,
    });
  };

  const requestRestore = (entry: HistoryEntry) => {
    setConfirmation({
      id: entry.id,
      action: "restore",
      title: "Restaurer ce fichier ?",
      message: `« ${entry.fileName} » redeviendra visible dans l’historique actif.`,
      confirmLabel: "Restaurer",
    });
  };

  const requestPermanentDelete = (entry: HistoryEntry) => {
    setPermanentDelete(false);
    setConfirmation({
      id: entry.id,
      action: "permanent",
      title: "Supprimer définitivement ?",
      message: `« ${entry.fileName} » sera supprimé immédiatement de l’historique et ne pourra pas être restauré.`,
      confirmLabel: "Supprimer définitivement",
    });
  };

  const executeConfirmation = async () => {
    if (!confirmation) return;
    const current = confirmation;
    setConfirmation(null);

    if (current.action === "trash") {
      await removeEntry(current.id, current.allowPermanent === true && permanentDelete);
      return;
    }

    if (current.action === "permanent") {
      await removeEntry(current.id, true);
      return;
    }

    const response = await fetch("/api/historique", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: current.id, action: "restore" }),
    });

    if (response.ok) {
      notifier("Fichier restauré dans l’historique.", "success");
      await loadHistory();
    } else {
      const payload = await response.json().catch(() => null);
      setError(payload?.error || "Le fichier n'a pas pu être restauré.");
    }
  };

  const level = storageLevel(data?.storage.percent ?? 0);
  const isAdmin = data?.role === "admin";
  const canDeleteHistory = data?.canDeleteHistory ?? false;

  const groupedEntries = useMemo(() => {
    const groups = new Map<string, HistoryEntry[]>();
    for (const entry of data?.entries ?? []) {
      const period = entry.periodLabel || "Période non précisée";
      const current = groups.get(period) ?? [];
      current.push(entry);
      groups.set(period, current);
    }
    return Array.from(groups.entries()).map(([period, entries]) => ({ period, entries }));
  }, [data?.entries]);

  const openPreview = async (id: string) => {
    setError("");
    try {
      const response = await fetch(`/api/historique?id=${encodeURIComponent(id)}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Aperçu indisponible.");
      if (!payload.apercu) throw new Error("Cet export a été enregistré avant l’activation de la consultation en ligne.");
      setPreview(payload as PreviewResponse);
    } catch (previewError) {
      const isNetworkError = previewError instanceof TypeError && /fetch|network/i.test(previewError.message);
      setError(isNetworkError ? "Cet espace nécessite le rétablissement de la connexion internet." : previewError instanceof Error ? previewError.message : "Aperçu indisponible.");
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
        <div className="flex flex-wrap justify-end gap-3">
          {data?.trashAvailable && (
            <button
              type="button"
              onClick={() => setShowTrash((visible) => !visible)}
              className={`relative inline-flex items-center justify-center gap-2 rounded-2xl border px-4 py-2 text-sm font-semibold shadow-sm transition ${showTrash ? "border-red-200 bg-red-50 text-red-700" : "border-gray-200 bg-white text-red-600 hover:bg-red-50"}`}
            >
              <Trash2 className="h-4 w-4" /> Corbeille
              <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">{data.trashCount}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadHistory()}
            className="inline-flex items-center justify-center gap-2 rounded-2xl border border-gray-200 bg-white px-4 py-2 text-sm font-semibold text-[#264387] shadow-sm hover:bg-gray-50"
          >
            <RefreshCw className="h-4 w-4" /> Actualiser
          </button>
        </div>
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
            <div className="mt-2 flex items-center gap-3"><p className="text-3xl font-bold text-[#1c6943]">{data.storage.percent.toFixed(1)} %</p><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${level.badge}`}>{level.label}</span></div>
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-gray-100"><div className={`h-full rounded-full transition-all duration-500 ${level.bar}`} style={{ width: `${Math.min(100, data.storage.percent)}%` }} /></div>
            <p className="mt-2 text-sm text-gray-500">{formatBytes(data.storage.databaseBytes)} sur {formatBytes(data.storage.limitBytes)}</p>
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

      {data?.role === "admin" && (data.cleanup?.count ?? 0) > 0 && data.storage.percent >= 80 && (
        <section className="rounded-[26px] border border-orange-200 bg-orange-50 p-5 text-orange-950 shadow-sm" aria-label="Nettoyage recommandé">
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div><h2 className="font-bold">Nettoyage recommandé</h2><p className="mt-1 text-sm leading-6">Le stockage atteint {data.storage.percent.toFixed(1)} %. Les exports de plus de 30 jours pourraient libérer environ <strong>{formatBytes(data.cleanup?.estimatedBytes ?? 0)}</strong>.</p></div>
            <span className="shrink-0 rounded-full bg-white/70 px-3 py-1 text-xs font-bold">{data.cleanup?.count} ancien{(data.cleanup?.count ?? 0) > 1 ? "s" : ""} export{(data.cleanup?.count ?? 0) > 1 ? "s" : ""}</span>
          </div>
          <div className="mt-4 overflow-x-auto rounded-2xl border border-orange-200 bg-white"><table className="w-full min-w-[620px] text-left text-xs"><thead className="bg-orange-100/70 font-bold uppercase tracking-wider text-orange-900"><tr><th className="px-4 py-3">Fichier</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Taille estimée</th><th className="px-4 py-3 text-right">Action</th></tr></thead><tbody className="divide-y divide-orange-100">{data.cleanup?.entries.map((entry) => <tr key={entry.id}><td className="px-4 py-3 font-semibold">{entry.fileName}</td><td className="px-4 py-3">{new Date(entry.createdAt).toLocaleDateString("fr-FR")}</td><td className="px-4 py-3">{formatBytes(entry.fileSizeBytes)}</td><td className="px-4 py-3 text-right"><button type="button" onClick={() => requestDelete({ ...entry, userName: null, previewAvailable: false })} className="rounded-xl px-3 py-2 font-semibold text-red-700 hover:bg-red-50">Supprimer</button></td></tr>)}</tbody></table></div>
        </section>
      )}

      {showTrash && data?.trashAvailable && (
        <section className="overflow-hidden rounded-[28px] border border-red-200 bg-red-50/60 shadow-sm" aria-label="Corbeille des fichiers">
          <div className="flex flex-col gap-3 border-b border-red-100 px-6 py-5 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="flex items-center gap-2 font-semibold text-red-950"><Trash2 className="h-5 w-5" /> Corbeille</h2>
              <p className="mt-1 text-xs text-red-800">Les fichiers y restent 30 jours avant suppression automatique. Vous pouvez les restaurer ou les supprimer définitivement.</p>
            </div>
            <span className="rounded-full bg-white/80 px-3 py-1 text-xs font-bold text-red-800">{data.trashCount} élément{data.trashCount > 1 ? "s" : ""}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead><tr className="bg-red-100/60 text-[11px] font-bold uppercase tracking-wider text-red-900"><th className="px-6 py-4">Fichier</th><th className="px-4 py-4">Période</th>{data.role === "admin" && <th className="px-4 py-4">Utilisateur</th>}<th className="px-4 py-4">Suppression automatique</th><th className="px-6 py-4 text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-red-100">
                {data.trashEntries.length === 0 && <tr><td colSpan={data.role === "admin" ? 5 : 4} className="px-6 py-10 text-center text-sm text-red-800">La corbeille est vide. Les prochains fichiers supprimés apparaîtront ici.</td></tr>}
                {data.trashEntries.map((entry) => (
                  <tr key={entry.id} className="fipa-list-row bg-white/60">
                    <td className="px-6 py-4 font-semibold text-gray-900"><span className="flex items-center gap-2"><FileSpreadsheet className="h-4 w-4 text-red-600" />{entry.fileName}</span><span className="mt-1 block text-xs font-normal text-gray-500">Supprimé le {entry.deletedAt ? new Date(entry.deletedAt).toLocaleString("fr-FR") : "—"}</span></td>
                    <td className="px-4 py-4 text-gray-600">{entry.periodLabel ?? "—"}</td>
                    {data.role === "admin" && <td className="px-4 py-4 text-gray-600">{entry.userName ?? "Utilisateur"}</td>}
                    <td className="px-4 py-4 text-gray-600">{entry.trashExpiresAt ? new Date(entry.trashExpiresAt).toLocaleDateString("fr-FR") : "—"}</td>
                    <td className="px-6 py-4"><div className="flex justify-end gap-2"><button type="button" onClick={() => requestRestore(entry)} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#1c6943] hover:bg-emerald-50"><RotateCcw className="h-4 w-4" />Restaurer</button><button type="button" onClick={() => requestPermanentDelete(entry)} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"><Trash2 className="h-4 w-4" />Supprimer définitivement</button></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {error && <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-700">{error}</div>}

      <section className="overflow-hidden rounded-[28px] border border-gray-100 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-5">
          <div>
            <h2 className="font-semibold text-gray-900">Fichiers générés</h2>
            <p className="mt-1 text-xs text-gray-500">Consultez les exports en ligne sans téléchargement. Une suppression les envoie d’abord dans la corbeille pendant 30 jours.</p>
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
              {groupedEntries.map((group) => (
                <Fragment key={group.period}>
                  <tr><td colSpan={isAdmin ? 7 : 6} className="bg-[#f4f7fb] px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#264387]">{group.period}</td></tr>
                  {group.entries.map((entry) => (
                    <tr key={entry.id} className="fipa-list-row">
                      <td className="px-6 py-4 font-semibold text-gray-900"><span className="flex items-center gap-2"><FileSpreadsheet className="h-4 w-4 text-[#1c6943]" />{entry.fileName}</span></td>
                      <td className="px-4 py-4 text-gray-600">{formatType(entry.exportType)}</td>
                      <td className="px-4 py-4 text-gray-600">{entry.periodLabel ?? "—"}</td>
                      {isAdmin && <td className="px-4 py-4 text-gray-600">{entry.userName ?? "Utilisateur"}</td>}
                      <td className="px-4 py-4 text-gray-600">{new Date(entry.createdAt).toLocaleString("fr-FR")}</td>
                      <td className="px-4 py-4 text-gray-600">{formatBytes(entry.fileSizeBytes)}</td>
                      <td className="px-6 py-4 text-right"><div className="flex justify-end gap-2">{entry.previewAvailable && <button type="button" onClick={() => void openPreview(entry.id)} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-[#264387] hover:bg-blue-50" title="Consulter sans télécharger"><Eye className="h-4 w-4" />Consulter</button>}{canDeleteHistory ? <button type="button" onClick={() => requestDelete(entry)} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50" title="Envoyer vers la corbeille"><Trash2 className="h-4 w-4" />Supprimer</button> : <span className="self-center text-xs text-gray-400">Suppression désactivée</span>}</div></td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {preview?.apercu && <ModalApercuExport fileName={preview.entry.fileName} feuilles={preview.apercu} onClose={() => setPreview(null)} />}
      <ConfirmDialog
        open={Boolean(confirmation)}
        title={confirmation?.title ?? "Confirmation"}
        message={confirmation?.message ?? "Confirmez-vous cette action ?"}
        confirmLabel={confirmation?.confirmLabel}
        permanentOption={confirmation?.allowPermanent ? "Supprimer définitivement sans passer par la corbeille" : undefined}
        permanentChecked={permanentDelete}
        onPermanentChange={confirmation?.allowPermanent ? setPermanentDelete : undefined}
        onCancel={() => setConfirmation(null)}
        onConfirm={() => void executeConfirmation()}
      />
    </div>
  );
}
