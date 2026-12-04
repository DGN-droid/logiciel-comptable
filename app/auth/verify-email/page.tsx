"use client";

import { FormEvent, Suspense, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Loader2, Mail, ShieldCheck } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import AuthCard, { AuthSubmitIcon } from "@/components/AuthCard";
import { authClient } from "@/lib/auth/client";

function VerifyEmailPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!email || !/^\d{6}$/.test(otp)) {
      setError("Saisissez l’adresse e-mail et le code à 6 chiffres reçus.");
      return;
    }

    setIsSubmitting(true);
    try {
      const { error: verifyError } = await authClient.emailOtp.verifyEmail({ email, otp });
      if (verifyError) {
        setError("Le code est invalide ou expiré. Demandez un nouveau code.");
        return;
      }

      router.replace("/auth/sign-in?verified=1");
    } catch {
      setError("La vérification n’a pas pu aboutir. Réessayez dans quelques instants.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleResend() {
    setError("");
    setNotice("");

    if (!email) {
      setError("Saisissez d’abord votre adresse e-mail.");
      return;
    }

    setIsResending(true);
    try {
      const { error: resendError } = await authClient.emailOtp.sendVerificationOtp({
        email,
        type: "email-verification",
      });
      if (resendError) {
        setError("Le code n’a pas pu être renvoyé. Réessayez dans quelques instants.");
        return;
      }

      setNotice("Un nouveau code vient d’être envoyé.");
    } catch {
      setError("Le code n’a pas pu être renvoyé. Réessayez dans quelques instants.");
    } finally {
      setIsResending(false);
    }
  }

  return (
    <AuthCard
      title="Vérifier votre e-mail"
      subtitle="Saisissez le code reçu pour activer votre compte utilisateur."
      footer={
        <p>
          Vous préférez vous connecter ?{" "}
          <Link href="/auth/sign-in" className="font-semibold text-[#1c6943] hover:text-[#155435]">
            Retour à la connexion
          </Link>
        </p>
      }
    >
      {error && (
        <div className="mb-5 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="mb-5 flex items-start gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="mb-5 flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-[#264387]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        <span>Le code est valable pendant une durée limitée. Vérifiez aussi vos courriers indésirables.</span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block">
          <span className="mb-2 block text-sm font-semibold text-gray-700">Adresse e-mail</span>
          <span className="relative block">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="vous@entreprise.com"
              required
              autoComplete="email"
              className="w-full border border-gray-200 bg-gray-50 py-3 pl-10 pr-4 text-sm outline-none focus:border-[#264387]"
            />
          </span>
        </label>

        <label className="block">
          <span className="mb-2 block text-sm font-semibold text-gray-700">Code de vérification</span>
          <input
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            value={otp}
            onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="123456"
            required
            autoComplete="one-time-code"
            className="w-full border border-gray-200 bg-gray-50 px-4 py-3 text-center text-lg font-semibold tracking-[0.35em] outline-none focus:border-[#264387]"
          />
        </label>

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-2 flex w-full items-center justify-center gap-2 bg-[#1c6943] px-4 py-3 text-sm font-semibold text-white shadow-[0_8px_18px_rgba(28,105,67,0.2)] transition hover:bg-[#155435] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <AuthSubmitIcon />}
          {isSubmitting ? "Vérification…" : "Vérifier l’adresse"}
        </button>

        <button
          type="button"
          onClick={handleResend}
          disabled={isResending}
          className="w-full px-4 py-2 text-sm font-semibold text-[#264387] transition hover:text-[#1c6943] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isResending ? "Envoi en cours…" : "Renvoyer le code"}
        </button>
      </form>
    </AuthCard>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-gray-50 px-5 text-sm text-gray-500">
          Chargement de la vérification…
        </main>
      }
    >
      <VerifyEmailPageContent />
    </Suspense>
  );
}
