import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { getUserAccess } from "@/lib/auth/access";

export async function GET() {
  const { data: session } = await auth.getSession();
  const user = session?.user;

  if (!user?.id) {
    return NextResponse.json({ error: "Session absente." }, { status: 401 });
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
