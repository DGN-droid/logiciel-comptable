import { auth } from "@/lib/auth/server";
import { getUserAccess } from "@/lib/auth/access";
import { NextRequest, NextResponse } from "next/server";

const protectRoutes = auth.middleware({ loginUrl: "/auth/sign-in" });

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Les écrans d'authentification et leur API doivent rester accessibles
  // avant la création de la première session.
  if (
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/api/auth/") ||
    pathname === "/api/access/sync"
  ) {
    return NextResponse.next();
  }

  const protectedResponse = await protectRoutes(request);
  if (protectedResponse.headers.has("location")) return protectedResponse;

  const { data: session } = await auth.getSession();
  if (session?.user?.id) {
    const access = await getUserAccess(session.user.id, { touch: false });
    if (!access?.isActive) {
      return NextResponse.redirect(new URL("/auth/sign-in?account=disabled", request.url));
    }

    const isApiRoute = pathname.startsWith("/api/");
    const isAdminPage = pathname.startsWith("/administration") || pathname === "/historique" || pathname === "/regles-majoration" || pathname === "/import-export";
    if (access.isPrimaryAdmin && !isApiRoute && !isAdminPage) {
      return NextResponse.redirect(new URL("/administration", request.url));
    }
  }

  return protectedResponse;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|branding|auth-slides).*)"],
};
