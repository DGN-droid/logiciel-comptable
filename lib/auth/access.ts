import { neon } from "@neondatabase/serverless";

export type AccessRole = "admin" | "user";
export type AccountStatus = "active" | "disabled" | "banned";

export interface UserAccess {
  authUserId: string;
  role: AccessRole;
  isActive: boolean;
  status: AccountStatus;
  canDeleteHistory: boolean;
  email: string | null;
  displayName: string | null;
  lastSeenAt: string | null;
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
  await sql`ALTER TABLE app.user_access ADD COLUMN IF NOT EXISTS email TEXT`;
  await sql`ALTER TABLE app.user_access ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'`;
  await sql`ALTER TABLE app.user_access ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ`;
  await sql`ALTER TABLE app.user_access ADD COLUMN IF NOT EXISTS can_delete_history BOOLEAN NOT NULL DEFAULT FALSE`;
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
    INSERT INTO app.user_access (auth_user_id, role, email, display_name, can_delete_history, last_seen_at)
    VALUES (${authUserId}, ${role}, ${email}, ${displayName ?? null}, ${role === "admin"}, NOW())
    ON CONFLICT (auth_user_id) DO UPDATE SET
      role = CASE
        WHEN app.user_access.role = 'admin' THEN 'admin'
        WHEN EXCLUDED.role = 'admin' THEN 'admin'
        ELSE app.user_access.role
      END,
      email = EXCLUDED.email,
      display_name = EXCLUDED.display_name,
      can_delete_history = CASE
        WHEN app.user_access.role = 'admin' OR EXCLUDED.role = 'admin' THEN TRUE
        ELSE app.user_access.can_delete_history
      END,
      last_seen_at = NOW(),
      updated_at = NOW()
    RETURNING auth_user_id, role, is_active, status, can_delete_history, email, display_name, last_seen_at
  `;

  const row = rows[0] as {
    auth_user_id: string;
    role: AccessRole;
    is_active: boolean;
    status: AccountStatus;
    can_delete_history: boolean;
    email: string | null;
    display_name: string | null;
    last_seen_at: string | null;
  };

  return {
    authUserId: row.auth_user_id,
    role: row.role,
    isActive: row.is_active && row.status === "active",
    status: row.status,
    canDeleteHistory: Boolean(row.can_delete_history) || row.role === "admin",
    email: row.email,
    displayName: row.display_name,
    lastSeenAt: row.last_seen_at,
  };
}

export async function getUserAccess(authUserId: string, options: { touch?: boolean } = {}): Promise<UserAccess | null> {
  const sql = getSql();
  await ensureAccessColumns();
  const rows = options.touch === false
    ? await sql`
        SELECT auth_user_id, role, is_active, status, can_delete_history, email, display_name, last_seen_at
        FROM app.user_access
        WHERE auth_user_id = ${authUserId}
        LIMIT 1
      `
    : await sql`
        UPDATE app.user_access
        SET last_seen_at = CASE WHEN status = 'active' AND is_active THEN NOW() ELSE last_seen_at END
        WHERE auth_user_id = ${authUserId}
        RETURNING auth_user_id, role, is_active, status, can_delete_history, email, display_name, last_seen_at
      `;

  if (rows.length === 0) return null;

  const row = rows[0] as {
    auth_user_id: string;
    role: AccessRole;
    is_active: boolean;
    status: AccountStatus;
    can_delete_history: boolean;
    email: string | null;
    display_name: string | null;
    last_seen_at: string | null;
  };

  return {
    authUserId: row.auth_user_id,
    role: row.role,
    isActive: row.is_active && row.status === "active",
    status: row.status,
    canDeleteHistory: Boolean(row.can_delete_history) || row.role === "admin",
    email: row.email,
    displayName: row.display_name,
    lastSeenAt: row.last_seen_at,
  };
}
