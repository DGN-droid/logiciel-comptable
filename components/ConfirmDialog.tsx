"use client";

import { AlertTriangle, X } from "lucide-react";

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirmer",
  cancelLabel = "Annuler",
  tone = "danger",
  permanentOption,
  permanentChecked = false,
  onPermanentChange,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  permanentOption?: string;
  permanentChecked?: boolean;
  onPermanentChange?: (checked: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <section className="w-full max-w-[460px] overflow-hidden rounded-[26px] border border-gray-200 bg-white shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="confirmation-title">
        <header className="flex items-start justify-between border-b border-gray-100 px-6 py-5">
          <div className="flex items-start gap-3">
            <span className={`mt-0.5 rounded-full p-2 ${tone === "danger" ? "bg-red-50 text-red-600" : "bg-blue-50 text-[#264387]"}`}><AlertTriangle className="h-5 w-5" /></span>
            <div><h2 id="confirmation-title" className="text-base font-bold text-gray-900">{title}</h2><p className="mt-1 text-sm leading-5 text-gray-600">{message}</p></div>
          </div>
          <button type="button" onClick={onCancel} className="rounded-xl p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700" aria-label="Fermer"><X className="h-5 w-5" /></button>
        </header>
        {permanentOption && onPermanentChange && (
          <label className="mx-6 mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-red-100 bg-red-50/70 p-3 text-sm text-red-900">
            <input
              type="checkbox"
              checked={permanentChecked}
              onChange={(event) => onPermanentChange(event.target.checked)}
              className="mt-0.5 h-4 w-4 accent-red-600"
            />
            <span>{permanentOption}</span>
          </label>
        )}
        <footer className="flex justify-end gap-3 px-6 py-4">
          <button type="button" onClick={onCancel} className="rounded-[14px] border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-100">{cancelLabel}</button>
          <button type="button" onClick={onConfirm} className={`rounded-[14px] px-4 py-2.5 text-sm font-semibold text-white transition hover:-translate-y-0.5 ${tone === "danger" ? "bg-red-600 hover:bg-red-700" : "bg-[#1c6943] hover:bg-[#155435]"}`}>{confirmLabel}</button>
        </footer>
      </section>
    </div>
  );
}
