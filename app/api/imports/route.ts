import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { auth } from "@/lib/auth/server";
import { getUserAccess } from "@/lib/auth/access";
import { hasAdminPermission } from "@/lib/auth/access";
import { rejectCrossOriginRequest } from "@/lib/auth/request-security";

const STATUTS = new Set(["queued", "reading", "analyzing", "ready", "confirmed", "completed", "failed", "cancelled"]);
const NIVEAUX_ERREUR = new Set(["info", "warning", "error"]);

function getSql() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL est manquante.");
  return neon(databaseUrl);
}

async function getIdentity() {
  const { data: session } = await auth.getSession();
  const user = session?.user;
  if (!user?.id) return null;
  const access = await getUserAccess(user.id);
  return access?.isActive ? { user, access } : null;
}

function entier(value: unknown, fallback = 0) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : fallback;
}

function pourcentage(value: unknown) {
  return Math.max(0, Math.min(100, entier(value)));
}

function texte(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function jsonSafe(value: unknown) {
  try {
    return JSON.stringify(value ?? {});
  } catch {
    return "{}";
  }
}

async function ensureImportTables() {
  const sql = getSql();
  await sql`CREATE SCHEMA IF NOT EXISTS app`;
  await sql`CREATE TABLE IF NOT EXISTS app.import_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id TEXT NOT NULL,
    file_name TEXT NOT NULL,
    file_format TEXT NOT NULL,
    file_size_bytes BIGINT NOT NULL DEFAULT 0,
    file_sha256 TEXT,
    status TEXT NOT NULL DEFAULT 'queued',
    progress_percent INTEGER NOT NULL DEFAULT 0,
    total_rows INTEGER NOT NULL DEFAULT 0,
    valid_rows INTEGER NOT NULL DEFAULT 0,
    invalid_rows INTEGER NOT NULL DEFAULT 0,
    detected_companies INTEGER NOT NULL DEFAULT 0,
    detected_agents INTEGER NOT NULL DEFAULT 0,
    detected_plannings INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  await sql`ALTER TABLE app.import_sessions ADD COLUMN IF NOT EXISTS file_sha256 TEXT`;
  await sql`ALTER TABLE app.import_sessions ADD COLUMN IF NOT EXISTS error_message TEXT`;
  await sql`ALTER TABLE app.import_sessions ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ`;
  await sql`ALTER TABLE app.import_sessions ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ`;
  await sql`ALTER TABLE app.import_sessions ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`;
  await sql`ALTER TABLE app.import_sessions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`;
  await sql`CREATE INDEX IF NOT EXISTS import_sessions_user_idx ON app.import_sessions(auth_user_id, created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS import_sessions_hash_idx ON app.import_sessions(auth_user_id, file_sha256) WHERE file_sha256 IS NOT NULL`;
  await sql`CREATE TABLE IF NOT EXISTS app.import_companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    import_session_id UUID NOT NULL REFERENCES app.import_sessions(id) ON DELETE CASCADE,
    company_key TEXT NOT NULL,
    company_name TEXT NOT NULL DEFAULT '',
    sector TEXT NOT NULL DEFAULT '',
    detected_agents INTEGER NOT NULL DEFAULT 0,
    detected_plannings INTEGER NOT NULL DEFAULT 0,
    validation_status TEXT NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (import_session_id, company_key)
  )`;
  await sql`CREATE TABLE IF NOT EXISTS app.import_errors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    import_session_id UUID NOT NULL REFERENCES app.import_sessions(id) ON DELETE CASCADE,
    row_number INTEGER,
    source_sheet TEXT,
    column_name TEXT,
    error_code TEXT NOT NULL,
    error_message TEXT NOT NULL,
    raw_value TEXT,
    severity TEXT NOT NULL DEFAULT 'error',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  await sql`CREATE INDEX IF NOT EXISTS import_errors_session_idx ON app.import_errors(import_session_id, row_number)`;
  await sql`CREATE TABLE IF NOT EXISTS app.import_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    import_session_id UUID NOT NULL REFERENCES app.import_sessions(id) ON DELETE CASCADE,
    auth_user_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    message TEXT NOT NULL,
    details JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  await sql`CREATE INDEX IF NOT EXISTS import_events_session_idx ON app.import_events(import_session_id, created_at DESC)`;
}

export async function GET() {
  try {
    const identity = await getIdentity();
    if (!identity) return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    await ensureImportTables();
    const sql = getSql();
    const voirTout = identity.access.role === "admin" && hasAdminPermission(identity.access, "history_all");
    const rows = voirTout
      ? await sql`
          SELECT id, auth_user_id, file_name, file_format, file_size_bytes, status, progress_percent,
                 total_rows, valid_rows, invalid_rows, detected_companies, detected_agents,
                 detected_plannings, error_message, started_at, completed_at, created_at, updated_at
          FROM app.import_sessions ORDER BY created_at DESC LIMIT 100
        `
      : await sql`
          SELECT id, auth_user_id, file_name, file_format, file_size_bytes, status, progress_percent,
                 total_rows, valid_rows, invalid_rows, detected_companies, detected_agents,
                 detected_plannings, error_message, started_at, completed_at, created_at, updated_at
          FROM app.import_sessions WHERE auth_user_id = ${identity.user.id}
          ORDER BY created_at DESC LIMIT 100
        `;
    return NextResponse.json({ imports: rows.map((row) => ({
      id: String(row.id),
      userId: String(row.auth_user_id),
      fileName: String(row.file_name),
      fileFormat: String(row.file_format),
      fileSizeBytes: Number(row.file_size_bytes ?? 0),
      status: String(row.status),
      progressPercent: Number(row.progress_percent ?? 0),
      totalRows: Number(row.total_rows ?? 0),
      validRows: Number(row.valid_rows ?? 0),
      invalidRows: Number(row.invalid_rows ?? 0),
      detectedCompanies: Number(row.detected_companies ?? 0),
      detectedAgents: Number(row.detected_agents ?? 0),
      detectedPlannings: Number(row.detected_plannings ?? 0),
      errorMessage: row.error_message ? String(row.error_message) : null,
      createdAt: new Date(String(row.created_at)).toISOString(),
      completedAt: row.completed_at ? new Date(String(row.completed_at)).toISOString() : null,
    })) });
  } catch (error) {
    console.error("Lecture de l’historique des imports impossible", error);
    return NextResponse.json({ error: "L’historique des imports n’a pas pu être chargé." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const originError = rejectCrossOriginRequest(request);
    if (originError) return originError;
    const identity = await getIdentity();
    if (!identity) return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    const body = await request.json() as { fileName?: string; fileFormat?: string; fileSizeBytes?: number; fileSha256?: string };
    const fileName = texte(body.fileName, 255);
    const fileFormat = texte(body.fileFormat, 20).toLowerCase();
    const fileSizeBytes = entier(body.fileSizeBytes);
    const fileSha256 = texte(body.fileSha256, 64);
    if (!fileName || !fileFormat || fileSizeBytes < 0 || (fileSha256 && !/^[a-f0-9]{64}$/i.test(fileSha256))) {
      return NextResponse.json({ error: "Les informations du fichier sont invalides." }, { status: 400 });
    }

    await ensureImportTables();
    const sql = getSql();
    const previous = fileSha256
      ? await sql`
          SELECT id, file_name, created_at
          FROM app.import_sessions
          WHERE auth_user_id = ${identity.user.id} AND file_sha256 = ${fileSha256}
          ORDER BY created_at DESC LIMIT 1
        `
      : [];
    const rows = await sql`
      INSERT INTO app.import_sessions (auth_user_id, file_name, file_format, file_size_bytes, file_sha256, status, progress_percent, started_at)
      VALUES (${identity.user.id}, ${fileName}, ${fileFormat}, ${fileSizeBytes}, ${fileSha256 || null}, 'reading', 5, NOW())
      RETURNING id
    `;
    const importId = String((rows[0] as { id: string }).id);
    await sql`
      INSERT INTO app.import_events (import_session_id, auth_user_id, event_type, message, details)
      VALUES (${importId}::uuid, ${identity.user.id}, 'started', 'Lecture du fichier commencée.', ${jsonSafe({ fileName, fileFormat })}::jsonb)
    `;
    return NextResponse.json({
      importId,
      duplicateOf: previous.length > 0 ? String((previous[0] as { id: string }).id) : null,
    });
  } catch (error) {
    console.error("Démarrage du suivi d’import impossible", error);
    return NextResponse.json({ error: "Le suivi de l’import n’a pas pu être démarré." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const originError = rejectCrossOriginRequest(request);
    if (originError) return originError;
    const identity = await getIdentity();
    if (!identity) return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    const body = await request.json() as {
      importId?: string;
      status?: string;
      progressPercent?: number;
      totalRows?: number;
      validRows?: number;
      invalidRows?: number;
      detectedCompanies?: number;
      detectedAgents?: number;
      detectedPlannings?: number;
      errorMessage?: string;
      companies?: Array<{ companyKey?: string; companyName?: string; sector?: string; detectedAgents?: number; detectedPlannings?: number }>;
      errors?: Array<{ rowNumber?: number; sourceSheet?: string; columnName?: string; errorCode?: string; errorMessage?: string; rawValue?: string; severity?: string }>;
      eventType?: string;
      eventMessage?: string;
    };
    if (!body.importId || !/^[0-9a-f-]{36}$/i.test(body.importId)) return NextResponse.json({ error: "Identifiant d’import invalide." }, { status: 400 });
    if (body.status && !STATUTS.has(body.status)) return NextResponse.json({ error: "Statut d’import invalide." }, { status: 400 });
    await ensureImportTables();
    const sql = getSql();
    const sessions = await sql`SELECT id, auth_user_id FROM app.import_sessions WHERE id = ${body.importId}::uuid LIMIT 1`;
    const session = sessions[0] as { id: string; auth_user_id: string } | undefined;
    if (!session) return NextResponse.json({ error: "Import introuvable." }, { status: 404 });
    if (identity.access.role !== "admin" && session.auth_user_id !== identity.user.id) return NextResponse.json({ error: "Accès interdit à cet import." }, { status: 403 });

    const statut = body.status;
    const progression = body.progressPercent === undefined ? null : pourcentage(body.progressPercent);
    const errorMessage = body.errorMessage ? texte(body.errorMessage, 1000) : null;
    await sql`
      UPDATE app.import_sessions
      SET status = COALESCE(${statut ?? null}, status),
          progress_percent = COALESCE(${progression}, progress_percent),
          total_rows = COALESCE(${body.totalRows === undefined ? null : entier(body.totalRows)}, total_rows),
          valid_rows = COALESCE(${body.validRows === undefined ? null : entier(body.validRows)}, valid_rows),
          invalid_rows = COALESCE(${body.invalidRows === undefined ? null : entier(body.invalidRows)}, invalid_rows),
          detected_companies = COALESCE(${body.detectedCompanies === undefined ? null : entier(body.detectedCompanies)}, detected_companies),
          detected_agents = COALESCE(${body.detectedAgents === undefined ? null : entier(body.detectedAgents)}, detected_agents),
          detected_plannings = COALESCE(${body.detectedPlannings === undefined ? null : entier(body.detectedPlannings)}, detected_plannings),
          error_message = COALESCE(${errorMessage}, error_message),
          completed_at = CASE WHEN ${statut ?? ""} IN ('completed', 'failed', 'cancelled') THEN NOW() ELSE completed_at END,
          updated_at = NOW()
      WHERE id = ${body.importId}::uuid
    `;

    for (const company of (body.companies ?? []).slice(0, 1000)) {
      const companyKey = texte(company.companyKey, 160);
      if (!companyKey) continue;
      await sql`
        INSERT INTO app.import_companies (import_session_id, company_key, company_name, sector, detected_agents, detected_plannings, validation_status)
        VALUES (${body.importId}::uuid, ${companyKey}, ${texte(company.companyName, 255)}, ${texte(company.sector, 160)}, ${entier(company.detectedAgents)}, ${entier(company.detectedPlannings)}, 'valid')
        ON CONFLICT (import_session_id, company_key) DO UPDATE SET
          company_name = EXCLUDED.company_name,
          sector = EXCLUDED.sector,
          detected_agents = EXCLUDED.detected_agents,
          detected_plannings = EXCLUDED.detected_plannings,
          updated_at = NOW()
      `;
    }

    for (const problem of (body.errors ?? []).slice(0, 1000)) {
      const errorCode = texte(problem.errorCode, 80);
      const message = texte(problem.errorMessage, 1000);
      if (!errorCode || !message) continue;
      const severity = NIVEAUX_ERREUR.has(String(problem.severity)) ? String(problem.severity) : "error";
      await sql`
        INSERT INTO app.import_errors (import_session_id, row_number, source_sheet, column_name, error_code, error_message, raw_value, severity)
        VALUES (${body.importId}::uuid, ${problem.rowNumber === undefined ? null : entier(problem.rowNumber)}, ${texte(problem.sourceSheet, 120) || null}, ${texte(problem.columnName, 120) || null}, ${errorCode}, ${message}, ${texte(problem.rawValue, 500) || null}, ${severity})
      `;
    }

    if (body.eventType && body.eventMessage) {
      await sql`
        INSERT INTO app.import_events (import_session_id, auth_user_id, event_type, message)
        VALUES (${body.importId}::uuid, ${session.auth_user_id}, ${texte(body.eventType, 80)}, ${texte(body.eventMessage, 500)})
      `;
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Mise à jour du suivi d’import impossible", error);
    return NextResponse.json({ error: "Le suivi de l’import n’a pas pu être mis à jour." }, { status: 500 });
  }
}
