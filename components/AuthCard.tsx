"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import AuthSlideshow from "@/components/AuthSlideshow";

export default function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <main className="relative isolate flex min-h-screen w-full items-center justify-center bg-gray-50 px-5 py-10 text-gray-900">
      <div className="absolute inset-0 -z-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#1c6943]/10 blur-3xl" />
        <div className="absolute -bottom-28 -right-24 h-96 w-96 rounded-full bg-[#264387]/10 blur-3xl" />
      </div>

      <section className="relative z-10 mx-auto grid w-full max-w-[1080px] overflow-hidden rounded-[28px] border border-gray-200 bg-white shadow-[0_24px_70px_rgba(18,47,78,0.14)] lg:grid-cols-[0.95fr_1.05fr]">
        <AuthSlideshow />

        <div className="p-6 sm:p-10">
          <div className="mb-8 lg:hidden">
            <Link href="/auth/sign-in" className="inline-flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow ring-1 ring-gray-200">
                <Image
                  src="/branding/logo-fipa.jpeg"
                  alt="Logo La FIPA"
                  width={36}
                  height={36}
                  unoptimized
                  className="rounded object-contain"
                />
              </span>
              <span>
                <span className="block text-sm font-bold tracking-[0.16em] text-[#1c6943]">LA FIPA</span>
                <span className="block text-xs text-gray-500">Heures supplémentaires</span>
              </span>
            </Link>
          </div>

          <div className="mb-8">
            <p className="mb-2 text-sm font-semibold uppercase tracking-[0.16em] text-[#1c6943]">Connexion sécurisée</p>
            <h1 className="text-2xl font-bold text-[#264387]">{title}</h1>
            <p className="mt-2 text-sm leading-6 text-gray-500">{subtitle}</p>
          </div>

          {children}

          <div className="mt-8 border-t border-gray-100 pt-5 text-sm text-gray-500">{footer}</div>
        </div>
      </section>
    </main>
  );
}

export function AuthSubmitIcon() {
  return <ArrowRight className="h-4 w-4" />;
}
