import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { syncUserAccess } from "@/lib/auth/access";
import { rejectCrossOriginRequest } from "@/lib/auth/request-security";

export async function POST(request: Request) {
  const originError = rejectCrossOriginRequest(request);
  if (originError) return originError;

  const { data: session } = await auth.getSession();
  const user = session?.user;

  if (!user?.id || !user.email) {
    return NextResponse.json({ error: "Session absente." }, { status: 401 });
  }

  try {
    const access = await syncUserAccess({
      authUserId: user.id,
      email: user.email,
      displayName: user.name,
    });

    return NextResponse.json({ access });
  } catch (error) {
    console.error("Synchronisation du profil d'accès impossible", error);
    return NextResponse.json(
      { error: "Le profil utilisateur n'a pas pu être synchronisé." },
      { status: 500 },
    );
  }
}
