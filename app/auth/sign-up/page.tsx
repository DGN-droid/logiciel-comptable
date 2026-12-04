"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Circle, Loader2, LockKeyhole, Mail, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import AuthCard, { AuthSubmitIcon } from "@/components/AuthCard";
import { authClient } from "@/lib/auth/client";
import { messageErreurAuth } from "@/lib/auth/messages";

export default function SignUpPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const passwordCriteria = [
    { label: "12 caractères minimum", valid: password.length >= 12 },
    { label: "Une majuscule", valid: /[A-Z]/.test(password) },
    { label: "Une minuscule", valid: /[a-z]/.test(password) },
    { label: "Un chiffre", valid: /\d/.test(password) },
    { label: "Un caractère spécial", valid: /[^A-Za-z0-9]/.test(password) },
  ];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (passwordCriteria.some((criterion) => !criterion.valid)) {
      setError("Le mot de passe ne respecte pas encore tous les critères de sécurité.");
      return;
    }

    if (password !== passwordConfirmation) {
      setError("Les deux mots de passe doivent être identiques.");
      return;
    }

    setIsSubmitting(true);

    try {
      const { error: signUpError } = await authClient.signUp.email({ name, email, password });
      if (signUpError) {
        setError(messageErreurAuth(signUpError, "sign-up"));
        setIsSubmitting(false);
        return;
      }

      router.replace("/auth/sign-in?created=1");
    } catch (signUpError) {
      setError(messageErreurAuth(signUpError, "sign-up"));
      setIsSubmitting(false);
    }
  }

  return (
    <AuthCard
      title="Créer un compte"
      subtitle="Les nouveaux comptes sont créés avec un accès utilisateur simple. Le compte administrateur est attribué séparément."
      footer={
        <p>
          Vous avez déjà un compte ?{" "}
          <Link href="/auth/sign-in" className="font-semibold text-[#1c6943] hover:text-[#155435]">
            Se connecter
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

      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block">
          <span className="mb-2 block text-sm font-semibold text-gray-700">Nom affiché</span>
          <span className="relative block">
            <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Votre nom"
              required
              autoComplete="name"
              className="w-full border border-gray-200 bg-gray-50 py-3 pl-10 pr-4 text-sm outline-none focus:border-[#264387]"
            />
          </span>
        </label>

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

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-gray-700">Mot de passe</span>
            <span className="relative block">
              <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="8 caractères minimum"
                required
                minLength={12}
                autoComplete="new-password"
                className="w-full border border-gray-200 bg-gray-50 py-3 pl-10 pr-4 text-sm outline-none focus:border-[#264387]"
              />
            </span>
            <span className="mt-3 grid grid-cols-1 gap-1 text-xs text-gray-500">
              {passwordCriteria.map((criterion) => (
                <span key={criterion.label} className={`flex items-center gap-1.5 ${criterion.valid ? "text-[#1c6943]" : "text-gray-500"}`}>
                  {criterion.valid ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
                  {criterion.label}
                </span>
              ))}
            </span>
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-gray-700">Confirmation</span>
            <span className="relative block">
              <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
              <input
                type="password"
                value={passwordConfirmation}
                onChange={(event) => setPasswordConfirmation(event.target.value)}
                placeholder="Répétez le mot de passe"
                required
                minLength={12}
                autoComplete="new-password"
                className="w-full border border-gray-200 bg-gray-50 py-3 pl-10 pr-4 text-sm outline-none focus:border-[#264387]"
              />
            </span>
          </label>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-2 flex w-full items-center justify-center gap-2 bg-[#1c6943] px-4 py-3 text-sm font-semibold text-white shadow-[0_8px_18px_rgba(28,105,67,0.2)] transition hover:bg-[#155435] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <AuthSubmitIcon />}
          {isSubmitting ? "Création…" : "Créer le compte"}
        </button>
      </form>
    </AuthCard>
  );
}
