import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { auth } from "@/lib/auth/server";
import { getUserAccess } from "@/lib/auth/access";
import { rejectCrossOriginRequest } from "@/lib/auth/request-security";

function getSql() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL est manquante.");
  return neon(databaseUrl);
}

async function currentAdmin() {
  const { data: session } = await auth.getSession();
  const user = session?.user;
  if (!user?.id) return null;
  const access = await getUserAccess(user.id);
  return access?.isActive && access.role === "admin" ? { user, access } : null;
}

async function ensureUserColumns() {
  const sql = getSql();
  await sql`ALTER TABLE app.user_access ADD COLUMN IF NOT EXISTS email TEXT`;
  await sql`ALTER TABLE app.user_access ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'`;
  await sql`ALTER TABLE app.user_access ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ`;
  await sql`ALTER TABLE app.user_access ADD COLUMN IF NOT EXISTS can_delete_history BOOLEAN NOT NULL DEFAULT FALSE`;
}

export async function GET() {
  try {
    const admin = await currentAdmin();
    if (!admin) return NextResponse.json({ error: "Réservé à l'administrateur." }, { status: 403 });

    await ensureUserColumns();
    const sql = getSql();
    const rows = await sql`
      SELECT auth_user_id, email, display_name, role, status, is_active, can_delete_history,
             last_seen_at, created_at, updated_at
      FROM app.user_access
      ORDER BY created_at ASC
    `;
    const users = rows.map((row) => ({
      id: String(row.auth_user_id),
      email: row.email ? String(row.email) : "—",
      name: row.display_name ? String(row.display_name) : "Utilisateur",
      role: String(row.role),
      status: String(row.status),
      isActive: Boolean(row.is_active) && String(row.status) === "active",
      canDeleteHistory: Boolean(row.can_delete_history) || String(row.role) === "admin",
      lastSeenAt: row.last_seen_at ? new Date(String(row.last_seen_at)).toISOString() : null,
      createdAt: new Date(String(row.created_at)).toISOString(),
    }));
    const connectedCount = users.filter((user) => user.isActive && user.lastSeenAt && Date.now() - new Date(user.lastSeenAt).getTime() < 15 * 60 * 1000).length;

    return NextResponse.json({ users, connectedCount });
  } catch (error) {
    console.error("Lecture des utilisateurs administrés impossible", error);
    return NextResponse.json({ error: "La liste des utilisateurs n'a pas pu être chargée." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const originError = rejectCrossOriginRequest(request);
    if (originError) return originError;

    const admin = await currentAdmin();
    if (!admin) return NextResponse.json({ error: "Réservé à l'administrateur." }, { status: 403 });

    const body = (await request.json()) as {
      userId?: string;
      action?: "activate" | "disable" | "ban" | "grant-history-delete" | "revoke-history-delete";
    };
    if (!body.userId || !body.action) return NextResponse.json({ error: "Action invalide." }, { status: 400 });
    if (!["activate", "disable", "ban", "grant-history-delete", "revoke-history-delete"].includes(body.action)) {
      return NextResponse.json({ error: "Action invalide." }, { status: 400 });
    }
    if (body.userId === admin.user.id && ["activate", "disable", "ban"].includes(body.action)) {
      return NextResponse.json({ error: "Vous ne pouvez pas modifier votre propre statut." }, { status: 400 });
    }

    if (body.action === "grant-history-delete" || body.action === "revoke-history-delete") {
      const sql = getSql();
      await ensureUserColumns();
      await sql`
        UPDATE app.user_access
        SET can_delete_history = ${body.action === "grant-history-delete"},
            updated_at = NOW()
        WHERE auth_user_id = ${body.userId}
          AND role <> 'admin'
      `;
      return NextResponse.json({ ok: true });
    }

    const nextStatus = body.action === "activate" ? "active" : body.action === "disable" ? "disabled" : "banned";
    const sql = getSql();
    await ensureUserColumns();
    await sql`
      UPDATE app.user_access
      SET status = ${nextStatus},
          is_active = ${nextStatus === "active"},
          updated_at = NOW()
      WHERE auth_user_id = ${body.userId}
    `;
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Modification du compte utilisateur impossible", error);
    return NextResponse.json({ error: "Le compte n'a pas pu être modifié." }, { status: 500 });
  }
}
