import { neon } from "@neondatabase/serverless";
import { normalizeAdminPermissions, permissionsForLevel, type AdminPermission, type AdminPermissions } from "@/lib/auth/permissions";

export type AccessRole = "admin" | "user";
export type AccountStatus = "active" | "disabled" | "banned";
export type AdminAccessLevel = "consultation" | "gestion" | "complet";

export interface UserAccess {
  authUserId: string;
  role: AccessRole;
  isActive: boolean;
  status: AccountStatus;
  email: string | null;
  displayName: string | null;
  lastSeenAt: string | null;
  adminAccessLevel: AdminAccessLevel | null;
  adminPermissions: AdminPermissions | null;
  isPrimaryAdmin: boolean;
}

function getSql() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL est manquante.");
  }
  return neon(databaseUrl);
}

async function ensureAccessColumns() {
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
  await sql`ALTER TABLE app.user_access ADD COLUMN IF NOT EXISTS email TEXT`;
  await sql`ALTER TABLE app.user_access ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'`;
  await sql`ALTER TABLE app.user_access ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ`;
  await sql`ALTER TABLE app.admin_delegations ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{}'::jsonb`;
  await sql`CREATE TABLE IF NOT EXISTS app.user_presence (
    auth_user_id TEXT NOT NULL,
    presence_date DATE NOT NULL,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (auth_user_id, presence_date)
  )`;
  await sql`CREATE INDEX IF NOT EXISTS user_presence_date_idx ON app.user_presence (presence_date, auth_user_id)`;
}

async function enregistrerPresenceDuJour(sql: ReturnType<typeof getSql>, authUserId: string) {
  await sql`
    INSERT INTO app.user_presence (auth_user_id, presence_date, first_seen_at, last_seen_at)
    VALUES (${authUserId}, (NOW() AT TIME ZONE 'Africa/Porto-Novo')::date, NOW(), NOW())
    ON CONFLICT (auth_user_id, presence_date)
    DO UPDATE SET last_seen_at = NOW()
  `;
}

export async function syncUserAccess({
  authUserId,
  email,
  displayName,
}: {
  authUserId: string;
  email: string;
  displayName?: string | null;
}): Promise<UserAccess> {
  const sql = getSql();
  await ensureAccessColumns();
  const configuredAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();

  const existingAdmin = await sql`
    SELECT auth_user_id
    FROM app.user_access
    WHERE role = 'admin'
    LIMIT 1
  `;

  const adminIsAvailable =
    configuredAdminEmail === email.trim().toLowerCase() &&
    (existingAdmin.length === 0 || existingAdmin[0].auth_user_id === authUserId);
  const role: AccessRole = adminIsAvailable ? "admin" : "user";

  const rows = await sql`
    INSERT INTO app.user_access (auth_user_id, role, email, display_name, last_seen_at)
    VALUES (${authUserId}, ${role}, ${email}, ${displayName ?? null}, NOW())
    ON CONFLICT (auth_user_id) DO UPDATE SET
      role = CASE
        WHEN app.user_access.role = 'admin' THEN 'admin'
        WHEN EXCLUDED.role = 'admin' THEN 'admin'
        ELSE app.user_access.role
      END,
      email = EXCLUDED.email,
      display_name = EXCLUDED.display_name,
      last_seen_at = NOW(),
      updated_at = NOW()
    RETURNING auth_user_id, role, is_active, status, email, display_name, last_seen_at
  `;

  const row = rows[0] as {
    auth_user_id: string;
    role: AccessRole;
    is_active: boolean;
    status: AccountStatus;
    email: string | null;
    display_name: string | null;
    last_seen_at: string | null;
  };

  await enregistrerPresenceDuJour(sql, row.auth_user_id);
  return (await getUserAccess(row.auth_user_id, { touch: false }))!;
}

export async function getUserAccess(authUserId: string, options: { touch?: boolean } = {}): Promise<UserAccess | null> {
  const sql = getSql();
  await ensureAccessColumns();
  const rows = options.touch === false
    ? await sql`
        SELECT auth_user_id, role, is_active, status, email, display_name, last_seen_at
        FROM app.user_access
        WHERE auth_user_id = ${authUserId}
        LIMIT 1
      `
    : await sql`
        UPDATE app.user_access
        SET last_seen_at = CASE WHEN status = 'active' AND is_active THEN NOW() ELSE last_seen_at END
        WHERE auth_user_id = ${authUserId}
        RETURNING auth_user_id, role, is_active, status, email, display_name, last_seen_at
      `;

  if (rows.length === 0) return null;

  if (options.touch !== false) await enregistrerPresenceDuJour(sql, authUserId);

  const row = rows[0] as {
    auth_user_id: string;
    role: AccessRole;
    is_active: boolean;
    status: AccountStatus;
    email: string | null;
    display_name: string | null;
    last_seen_at: string | null;
  };

  const primaryAdmin = row.role === "admin";
  let adminAccessLevel: AdminAccessLevel | null = primaryAdmin ? "complet" : null;
  let adminPermissions: AdminPermissions | null = primaryAdmin ? permissionsForLevel("complet") : null;
  let effectiveRole: AccessRole = row.role;

  if (!primaryAdmin && row.is_active && row.status === "active") {
    const delegationRows = await sql`
      SELECT access_level, permissions
      FROM app.admin_delegations
      WHERE auth_user_id = ${authUserId} AND is_active = TRUE
      LIMIT 1
    `;
    const delegatedLevel = String(delegationRows[0]?.access_level ?? "");
    if (["consultation", "gestion", "complet"].includes(delegatedLevel)) {
      effectiveRole = "admin";
      adminAccessLevel = delegatedLevel as AdminAccessLevel;
      adminPermissions = normalizeAdminPermissions(adminAccessLevel, delegationRows[0]?.permissions);
    }
  }

  return {
    authUserId: row.auth_user_id,
    role: effectiveRole,
    isActive: row.is_active && row.status === "active",
    status: row.status,
    email: row.email,
    displayName: row.display_name,
    lastSeenAt: row.last_seen_at,
    adminAccessLevel,
    adminPermissions,
    isPrimaryAdmin: primaryAdmin,
  };
}

export function hasAdminPermission(access: UserAccess | null | undefined, permission: AdminPermission) {
  return Boolean(access?.isActive && access.role === "admin" && access.adminPermissions?.[permission]);
}
