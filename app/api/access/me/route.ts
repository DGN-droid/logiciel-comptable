import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { getUserAccess } from "@/lib/auth/access";

function sessionExpiredResponse() {
  const response = NextResponse.json({ error: "Session absente ou expirée." }, { status: 401 });
  [
    "__Secure-neon-auth.local.session_data",
    "__Secure-neon-auth.local.session_token",
    "neon-auth.local.session_data",
    "neon-auth.local.session_token",
  ].forEach((name) => response.cookies.set(name, "", { expires: new Date(0), path: "/", secure: name.startsWith("__Secure-") }));
  return response;
}

export async function GET() {
  const { data: session } = await auth.getSession();
  const user = session?.user;

  if (!user?.id) {
    return sessionExpiredResponse();
  }

  try {
    const access = await getUserAccess(user.id);
    return NextResponse.json({
      access,
      user: {
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Lecture du profil d'accès impossible", error);
    return NextResponse.json(
      { error: "Le profil utilisateur n'a pas pu être chargé." },
      { status: 500 },
    );
  }
}
