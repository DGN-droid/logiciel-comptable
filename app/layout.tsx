import type { Metadata } from "next";
import "./globals.css";
import ClientLayoutWrapper from "@/components/ClientLayoutWrapper";
import { DonneesProvider } from "@/contexts/DonneesContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { UserAccessProvider } from "@/lib/auth/use-user-access";

export const metadata: Metadata = {
  title: "La FIPA - Heures Supplémentaires",
  description: "Application de gestion des heures supplémentaires pour le cabinet comptable La FIPA",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="fr"
      className="h-full antialiased"
    >
      <body className="min-h-full flex bg-gray-50 text-gray-900 font-sans">
        <DonneesProvider>
          <ThemeProvider>
            <UserAccessProvider>
              <ClientLayoutWrapper>{children}</ClientLayoutWrapper>
            </UserAccessProvider>
          </ThemeProvider>
        </DonneesProvider>
      </body>
    </html>
  );
}
