import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { auth } from "@/lib/auth/server";
import { getUserAccess, hasAdminPermission, type AdminAccessLevel } from "@/lib/auth/access";
import type { AdminPermission } from "@/lib/auth/permissions";
import { rejectCrossOriginRequest } from "@/lib/auth/request-security";

function getSql() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL est manquante.");
  return neon(databaseUrl);
}

const ADMIN_LEVEL_RANK: Record<AdminAccessLevel, number> = { consultation: 1, gestion: 2, complet: 3 };

async function currentAdmin(requiredLevel: AdminAccessLevel = "consultation", requiredPermission?: AdminPermission | AdminPermission[]) {
  const { data: session } = await auth.getSession();
  const user = session?.user;
  if (!user?.id) return null;
  const access = await getUserAccess(user.id);
  const permissionAllowed = requiredPermission
    ? (Array.isArray(requiredPermission) ? requiredPermission.some((permission) => hasAdminPermission(access, permission)) : hasAdminPermission(access, requiredPermission))
    : true;
  const levelAllowed = requiredPermission ? true : Boolean(access?.adminAccessLevel && ADMIN_LEVEL_RANK[access.adminAccessLevel] >= ADMIN_LEVEL_RANK[requiredLevel]);
  return access?.isActive && access.role === "admin" && levelAllowed && permissionAllowed
    ? { user, access }
    : null;
}

async function ensureUserColumns() {
  const sql = getSql();
  await sql`ALTER TABLE app.user_access ADD COLUMN IF NOT EXISTS email TEXT`;
  await sql`ALTER TABLE app.user_access ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'`;
  await sql`ALTER TABLE app.user_access ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ`;
  await sql`CREATE TABLE IF NOT EXISTS app.deleted_user_access (
    auth_user_id TEXT PRIMARY KEY,
    deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_by TEXT NOT NULL
  )`;
}

export async function GET() {
  try {
    const admin = await currentAdmin("consultation", ["dashboard", "users_view", "companies_assign"]);
    if (!admin) return NextResponse.json({ error: "Réservé à l'administrateur." }, { status: 403 });

    await ensureUserColumns();
    const sql = getSql();
    const rows = await sql`
      SELECT u.auth_user_id, u.email, u.display_name, u.role, u.status, u.is_active,
             d.access_level AS delegated_admin_level,
             u.last_seen_at, u.created_at, u.updated_at,
             (p.auth_user_id IS NOT NULL) AS present_today
      FROM app.user_access u
      LEFT JOIN app.admin_delegations d ON d.auth_user_id = u.auth_user_id AND d.is_active = TRUE
      LEFT JOIN app.user_presence p
        ON p.auth_user_id = u.auth_user_id
       AND p.presence_date = (NOW() AT TIME ZONE 'Africa/Porto-Novo')::date
      WHERE NOT EXISTS (SELECT 1 FROM app.deleted_user_access deleted WHERE deleted.auth_user_id = u.auth_user_id)
      ORDER BY u.created_at ASC
    `;
    const users = rows.map((row) => ({
      id: String(row.auth_user_id),
      email: row.email ? String(row.email) : "—",
      name: row.display_name ? String(row.display_name) : "Utilisateur",
      role: String(row.role),
        delegatedAdminLevel: row.delegated_admin_level ? String(row.delegated_admin_level) : null,
      status: String(row.status),
      isActive: Boolean(row.is_active) && String(row.status) === "active",
      lastSeenAt: row.last_seen_at ? new Date(String(row.last_seen_at)).toISOString() : null,
      presentToday: Boolean(row.present_today),
      createdAt: new Date(String(row.created_at)).toISOString(),
    }));
    const connectedCount = users.filter((user) => user.isActive && user.lastSeenAt && Date.now() - new Date(user.lastSeenAt).getTime() < 15 * 60 * 1000).length;
    const internalUsers = users.filter((user) => user.isActive && user.role !== "admin");
    const presentCount = internalUsers.filter((user) => user.presentToday).length;
    const absentUsers = internalUsers.filter((user) => !user.presentToday);
    const absentCount = absentUsers.length;
    const internalAbsenceCount = absentCount;

    return NextResponse.json({
      users,
      connectedCount,
      presentCount,
      absentCount,
      internalAbsenceCount,
      internalUserCount: internalUsers.length,
      absentUsers: absentUsers.map((user) => ({ id: user.id, name: user.name, email: user.email })),
    });
  } catch (error) {
    console.error("Lecture des utilisateurs administrés impossible", error);
    return NextResponse.json({ error: "La liste des utilisateurs n'a pas pu être chargée." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const originError = rejectCrossOriginRequest(request);
    if (originError) return originError;

    const admin = await currentAdmin("complet", "users_delete");
    if (!admin) return NextResponse.json({ error: "Réservé à l'administrateur complet." }, { status: 403 });

    const body = (await request.json()) as { userId?: string };
    if (!body.userId) return NextResponse.json({ error: "Utilisateur manquant." }, { status: 400 });
    if (body.userId === admin.user.id) return NextResponse.json({ error: "Vous ne pouvez pas supprimer votre propre compte." }, { status: 400 });

    const sql = getSql();
    await ensureUserColumns();
    const targetRows = await sql`
      SELECT role FROM app.user_access
      WHERE auth_user_id = ${body.userId}
      LIMIT 1
    `;
    if (targetRows.length === 0) return NextResponse.json({ error: "Utilisateur introuvable." }, { status: 404 });
    if (String(targetRows[0].role) === "admin") return NextResponse.json({ error: "Un compte administrateur ne peut pas être supprimé ici." }, { status: 400 });

    await sql`
      INSERT INTO app.deleted_user_access (auth_user_id, deleted_by)
      VALUES (${body.userId}, ${admin.user.id})
      ON CONFLICT (auth_user_id) DO UPDATE SET deleted_at = NOW(), deleted_by = ${admin.user.id}
    `;
    await sql`DELETE FROM app.admin_delegations WHERE auth_user_id = ${body.userId}`;
    await sql`
      UPDATE app.entreprise_access
      SET createur_utilisateur_id = CASE WHEN createur_utilisateur_id = ${body.userId} THEN 'system' ELSE createur_utilisateur_id END,
          utilisateur_assigne_id = CASE WHEN utilisateur_assigne_id = ${body.userId} THEN NULL ELSE utilisateur_assigne_id END,
          updated_at = NOW()
      WHERE createur_utilisateur_id = ${body.userId} OR utilisateur_assigne_id = ${body.userId}
    `;

    let authDeleted = false;
    try {
      const result = await auth.admin.removeUser({
        userId: body.userId,
        fetchOptions: { headers: request.headers },
      });
      authDeleted = result.error == null && result.data?.success === true;
    } catch (authError) {
      console.warn("Suppression du compte Neon Auth non disponible, retrait de la plateforme appliqué", authError);
    }

    await sql`DELETE FROM app.user_access WHERE auth_user_id = ${body.userId}`;
    return NextResponse.json({ ok: true, authDeleted });
  } catch (error) {
    console.error("Suppression du compte utilisateur impossible", error);
    return NextResponse.json({ error: "Le compte n'a pas pu être supprimé." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const originError = rejectCrossOriginRequest(request);
    if (originError) return originError;

    const admin = await currentAdmin("gestion", "users_manage");
    if (!admin) return NextResponse.json({ error: "Réservé à l'administrateur." }, { status: 403 });

    const body = (await request.json()) as {
      userId?: string;
      action?: "activate" | "disable" | "ban";
    };
    if (!body.userId || !body.action) return NextResponse.json({ error: "Action invalide." }, { status: 400 });
    if (!["activate", "disable", "ban"].includes(body.action)) {
      return NextResponse.json({ error: "Action invalide." }, { status: 400 });
    }
    if (body.userId === admin.user.id && ["activate", "disable", "ban"].includes(body.action)) {
      return NextResponse.json({ error: "Vous ne pouvez pas modifier votre propre statut." }, { status: 400 });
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
