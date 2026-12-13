"use client";

import { FormEvent, Suspense, useState } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, Mail, LockKeyhole } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import AuthCard, { AuthSubmitIcon } from "@/components/AuthCard";
import { authClient } from "@/lib/auth/client";
import { messageErreurAuth } from "@/lib/auth/messages";
import { useUserAccess } from "@/lib/auth/use-user-access";

function SignInPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { refreshAccess } = useUserAccess();

  const accountCreated = searchParams.get("created") === "1";
  const emailVerified = searchParams.get("verified") === "1";
  const accountDisabled = searchParams.get("account") === "disabled";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const { error: signInError } = await authClient.signIn.email({ email, password });
      if (signInError) {
        setError(messageErreurAuth(signInError, "sign-in"));
        setIsSubmitting(false);
        return;
      }

      const syncResponse = await fetch("/api/access/sync", { method: "POST" });
      if (!syncResponse.ok) {
        setError("La session est valide, mais le profil administrateur n’a pas pu être chargé. Réessayez.");
        setIsSubmitting(false);
        return;
      }

      const syncPayload = await syncResponse.json();
      await refreshAccess();
      const access = syncPayload.access;
      const destination = !access?.isPrimaryAdmin
        ? "/"
        : access.adminPermissions?.dashboard
          ? "/administration"
          : access.adminPermissions?.users_view
            ? "/administration/utilisateurs"
            : access.adminPermissions?.companies_view
              ? "/administration/entreprises"
              : access.adminPermissions?.history_all
                ? "/historique"
                : "/administration";
      router.replace(destination);
      router.refresh();
    } catch (signInError) {
      setError(messageErreurAuth(signInError, "sign-in"));
      setIsSubmitting(false);
    }
  }

  return (
    <AuthCard
      title="Connexion"
      subtitle="Accédez à votre espace de suivi des agents, des plannings et des heures supplémentaires."
      footer={
        <p>
          Pas encore de compte ?{" "}
          <Link href="/auth/sign-up" className="font-semibold text-[#1c6943] hover:text-[#155435]">
            Créer un compte
          </Link>
        </p>
      }
    >
      {accountCreated && (
        <div className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Votre compte est créé. Connectez-vous pour continuer.
        </div>
      )}

      {emailVerified && (
        <div className="mb-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Votre adresse e-mail est confirmée. Vous pouvez maintenant vous connecter.
        </div>
      )}

      {accountDisabled && (
        <div className="mb-5 flex items-start gap-2 rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-medium text-orange-900" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Votre compte a été bloqué par l’administrateur. Contactez l’administrateur pour demander son déblocage.</span>
        </div>
      )}

      {error && (
        <div className="mb-5 flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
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
          <span className="mb-2 block text-sm font-semibold text-gray-700">Mot de passe</span>
          <span className="relative block">
            <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Votre mot de passe"
              required
              minLength={8}
              autoComplete="current-password"
              className="w-full border border-gray-200 bg-gray-50 py-3 pl-10 pr-4 text-sm outline-none focus:border-[#264387]"
            />
          </span>
        </label>

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex w-full items-center justify-center gap-2 bg-[#1c6943] px-4 py-3 text-sm font-semibold text-white shadow-[0_8px_18px_rgba(28,105,67,0.2)] transition hover:bg-[#155435] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <AuthSubmitIcon />}
          {isSubmitting ? "Connexion…" : "Se connecter"}
        </button>
      </form>
    </AuthCard>
  );
}

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-gray-50 px-5 text-sm text-gray-500">
          Chargement de la connexion…
        </main>
      }
    >
      <SignInPageContent />
    </Suspense>
  );
}
