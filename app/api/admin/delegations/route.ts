import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { auth } from "@/lib/auth/server";
import { getUserAccess, type AdminAccessLevel } from "@/lib/auth/access";
import { rejectCrossOriginRequest } from "@/lib/auth/request-security";
import { ADMIN_PERMISSION_KEYS, normalizeAdminPermissions, permissionsForLevel, type AdminPermissions } from "@/lib/auth/permissions";

const NIVEAUX_ADMIN: AdminAccessLevel[] = ["consultation", "gestion", "complet"];

function getSql() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL est manquante.");
  return neon(databaseUrl);
}

async function ensureDelegationTable() {
  const sql = getSql();
  await sql`CREATE SCHEMA IF NOT EXISTS app`;
  await sql`CREATE TABLE IF NOT EXISTS app.admin_delegations (
    id UUID PRIMARY KEY,
    auth_user_id TEXT NOT NULL UNIQUE,
    delegated_by TEXT NOT NULL,
    access_level TEXT NOT NULL DEFAULT 'consultation',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT admin_delegations_access_level CHECK (access_level IN ('consultation', 'gestion', 'complet'))
  )`;
  await sql`CREATE INDEX IF NOT EXISTS admin_delegations_active ON app.admin_delegations (auth_user_id) WHERE is_active = TRUE`;
  await sql`ALTER TABLE app.admin_delegations ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{}'::jsonb`;
}

async function currentPrimaryAdmin() {
  const { data: session } = await auth.getSession();
  const user = session?.user;
  if (!user?.id) return null;
  const access = await getUserAccess(user.id);
  return access?.isActive && access.isPrimaryAdmin ? { user, access } : null;
}

async function ensureNotificationsTable() {
  const sql = getSql();
  await sql`CREATE TABLE IF NOT EXISTS app.notifications (
    id TEXT PRIMARY KEY,
    recipient_user_id TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'info',
    message TEXT NOT NULL,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
}

export async function GET() {
  try {
    const admin = await currentPrimaryAdmin();
    if (!admin) return NextResponse.json({ error: "Réservé à l'administrateur principal." }, { status: 403 });
    await ensureDelegationTable();
    const sql = getSql();
    const rows = await sql`
      SELECT d.auth_user_id, d.access_level, d.permissions, d.created_at, d.updated_at,
             u.display_name, u.email
      FROM app.admin_delegations d
      INNER JOIN app.user_access u ON u.auth_user_id = d.auth_user_id
      WHERE d.is_active = TRUE
      ORDER BY u.display_name ASC, u.email ASC
    `;
    const users = await sql`
      SELECT auth_user_id, display_name, email
      FROM app.user_access
      WHERE role = 'user' AND status = 'active' AND is_active = TRUE
      ORDER BY display_name ASC, email ASC
    `;
    return NextResponse.json({
      users: users.map((row) => ({ id: String(row.auth_user_id), name: row.display_name ? String(row.display_name) : "Utilisateur", email: row.email ? String(row.email) : "" })),
      delegations: rows.map((row) => ({
        id: String(row.auth_user_id),
        userId: String(row.auth_user_id),
        name: row.display_name ? String(row.display_name) : "Utilisateur",
        email: row.email ? String(row.email) : "",
        accessLevel: String(row.access_level),
        permissions: normalizeAdminPermissions(String(row.access_level) as AdminAccessLevel, row.permissions),
        createdAt: new Date(String(row.created_at)).toISOString(),
        updatedAt: new Date(String(row.updated_at)).toISOString(),
      })),
    });
  } catch (error) {
    console.error("Lecture des délégations administratives impossible", error);
    return NextResponse.json({ error: "Les délégations administratives n'ont pas pu être chargées." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const originError = rejectCrossOriginRequest(request);
  if (originError) return originError;

  try {
    const admin = await currentPrimaryAdmin();
    if (!admin) return NextResponse.json({ error: "Réservé à l'administrateur principal." }, { status: 403 });
    const body = await request.json() as { userId?: string; accessLevel?: string; permissions?: Partial<AdminPermissions> };
    const userId = String(body.userId ?? "").trim();
    const accessLevel = String(body.accessLevel ?? "").trim() as AdminAccessLevel;
    if (!userId || !NIVEAUX_ADMIN.includes(accessLevel)) return NextResponse.json({ error: "Utilisateur ou niveau de droits invalide." }, { status: 400 });
    if (userId === admin.user.id) return NextResponse.json({ error: "Le compte administrateur principal ne peut pas être délégué à lui-même." }, { status: 400 });

    await ensureDelegationTable();
    await ensureNotificationsTable();
    const sql = getSql();
    const users = await sql`
      SELECT display_name, email
      FROM app.user_access
      WHERE auth_user_id = ${userId} AND role = 'user' AND status = 'active' AND is_active = TRUE
      LIMIT 1
    `;
    if (users.length === 0) return NextResponse.json({ error: "L'utilisateur doit être actif et avoir un compte utilisateur simple." }, { status: 400 });
    const user = users[0] as { display_name?: string | null; email?: string | null };
    const requestedPermissions = body.permissions && typeof body.permissions === "object" && !Array.isArray(body.permissions)
      ? body.permissions
      : permissionsForLevel(accessLevel);
    const invalidPermission = Object.keys(requestedPermissions).find((key) => !ADMIN_PERMISSION_KEYS.includes(key as typeof ADMIN_PERMISSION_KEYS[number]));
    if (invalidPermission) return NextResponse.json({ error: "Un droit administratif est invalide." }, { status: 400 });
    const permissions = normalizeAdminPermissions(accessLevel, requestedPermissions);
    await sql`
      INSERT INTO app.admin_delegations (id, auth_user_id, delegated_by, access_level, permissions, is_active)
      VALUES (${crypto.randomUUID()}::uuid, ${userId}, ${admin.user.id}, ${accessLevel}, ${JSON.stringify(permissions)}::jsonb, TRUE)
      ON CONFLICT (auth_user_id) DO UPDATE SET
        delegated_by = EXCLUDED.delegated_by,
        access_level = EXCLUDED.access_level,
        permissions = EXCLUDED.permissions,
        is_active = TRUE,
        updated_at = NOW()
    `;
    const label = accessLevel === "consultation" ? "consultation" : accessLevel === "gestion" ? "gestion" : "complets";
    await sql`
      INSERT INTO app.notifications (id, recipient_user_id, type, message)
      VALUES (${crypto.randomUUID()}, ${userId}, 'info', ${`Des droits administratifs de ${label} vous ont été attribués.`})
    `;
    return NextResponse.json({ ok: true, user: { id: userId, name: user.display_name ?? "Utilisateur", email: user.email ?? "" }, accessLevel, permissions });
  } catch (error) {
    console.error("Délégation administrative impossible", error);
    return NextResponse.json({ error: "La délégation administrative n'a pas pu être enregistrée." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const originError = rejectCrossOriginRequest(request);
  if (originError) return originError;

  try {
    const admin = await currentPrimaryAdmin();
    if (!admin) return NextResponse.json({ error: "Réservé à l'administrateur principal." }, { status: 403 });
    const body = await request.json() as { userId?: string };
    const userId = String(body.userId ?? "").trim();
    if (!userId || userId === admin.user.id) return NextResponse.json({ error: "Utilisateur invalide." }, { status: 400 });
    await ensureDelegationTable();
    await ensureNotificationsTable();
    const sql = getSql();
    await sql`
      UPDATE app.admin_delegations
      SET is_active = FALSE, updated_at = NOW()
      WHERE auth_user_id = ${userId}
    `;
    await sql`
      INSERT INTO app.notifications (id, recipient_user_id, type, message)
      VALUES (${crypto.randomUUID()}, ${userId}, 'warning', 'Vos droits administratifs ont été retirés par l’administrateur principal.')
    `;
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Retrait de la délégation administrative impossible", error);
    return NextResponse.json({ error: "Le retrait des droits administratifs n'a pas pu être enregistré." }, { status: 500 });
  }
}
