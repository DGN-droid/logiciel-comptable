import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { auth } from "@/lib/auth/server";
import { getUserAccess } from "@/lib/auth/access";
import { rejectCrossOriginRequest } from "@/lib/auth/request-security";

const STORAGE_LIMIT_BYTES = Number(process.env.HISTORY_STORAGE_LIMIT_BYTES ?? 1073741824);
const MAX_RECORDED_FILE_SIZE_BYTES = 250 * 1024 * 1024;
const MAX_PREVIEW_BYTES = 512 * 1024;

function getSql() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL est manquante.");
  return neon(databaseUrl);
}

async function ensureHistoryTable() {
  const sql = getSql();
  await sql`CREATE SCHEMA IF NOT EXISTS app`;
  await sql`
    CREATE TABLE IF NOT EXISTS app.export_history (
      id BIGSERIAL PRIMARY KEY,
      auth_user_id TEXT NOT NULL,
      file_name TEXT NOT NULL,
      export_type TEXT NOT NULL,
      period_label TEXT,
      file_size_bytes BIGINT NOT NULL DEFAULT 0,
      preview_json JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`ALTER TABLE app.export_history ADD COLUMN IF NOT EXISTS preview_json JSONB`;
  await sql`ALTER TABLE app.export_history ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`;
  await sql`ALTER TABLE app.export_history ADD COLUMN IF NOT EXISTS trash_expires_at TIMESTAMPTZ`;
  await sql`ALTER TABLE app.export_history ADD COLUMN IF NOT EXISTS deleted_by TEXT`;
  await sql`CREATE INDEX IF NOT EXISTS export_history_user_date ON app.export_history (auth_user_id, created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS export_history_trash_date ON app.export_history (deleted_at, trash_expires_at)`;
  await sql`
    CREATE TABLE IF NOT EXISTS app.export_history_trash_state (
      scope_key TEXT PRIMARY KEY,
      first_deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`DELETE FROM app.export_history WHERE deleted_at IS NOT NULL AND trash_expires_at IS NOT NULL AND trash_expires_at <= NOW()`;
}

async function getIdentity() {
  const { data: session } = await auth.getSession();
  const user = session?.user;
  if (!user?.id) return null;
  const access = await getUserAccess(user.id);
  if (!access?.isActive) return null;
  return { user, access };
}

function numberValue(value: unknown) {
  const result = Number(value ?? 0);
  return Number.isFinite(result) && result >= 0 ? result : 0;
}

function sanitizePreview(value: unknown) {
  if (!Array.isArray(value)) return null;
  const sheets = value.slice(0, 4).map((sheet) => {
    if (!sheet || typeof sheet !== "object") return null;
    const candidate = sheet as { nom?: unknown; lignes?: unknown };
    if (typeof candidate.nom !== "string" || !Array.isArray(candidate.lignes)) return null;
    const lignes = candidate.lignes.slice(0, 300).map((ligne) => {
      if (!Array.isArray(ligne)) return null;
      return ligne.slice(0, 30).map((cellule) => {
        if (cellule === null || typeof cellule === "string" || typeof cellule === "number" || typeof cellule === "boolean") {
          return typeof cellule === "string" ? cellule.slice(0, 500) : cellule;
        }
        return String(cellule).slice(0, 500);
      });
    });
    return lignes.every(Boolean) ? { nom: candidate.nom.slice(0, 80), lignes } : null;
  });
  if (!sheets.every(Boolean)) return null;
  const sanitized = sheets as Array<{ nom: string; lignes: Array<Array<string | number | boolean | null>> }>;
  return JSON.stringify(sanitized).length <= MAX_PREVIEW_BYTES ? sanitized : null;
}

function serializePreview(value: unknown) {
  if (!value) return null;
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}

function mapEntry(entry: Record<string, unknown>) {
  return {
    id: String(entry.id),
    userId: String(entry.auth_user_id),
    userName: entry.display_name ? String(entry.display_name) : null,
    fileName: String(entry.file_name),
    exportType: String(entry.export_type),
    periodLabel: entry.period_label ? String(entry.period_label) : null,
    fileSizeBytes: numberValue(entry.file_size_bytes),
    previewAvailable: Boolean(entry.preview_json),
    createdAt: new Date(String(entry.created_at)).toISOString(),
    deletedAt: entry.deleted_at ? new Date(String(entry.deleted_at)).toISOString() : null,
    trashExpiresAt: entry.trash_expires_at ? new Date(String(entry.trash_expires_at)).toISOString() : null,
    deletedBy: entry.deleted_by ? String(entry.deleted_by) : null,
  };
}

export async function GET(request: Request) {
  try {
    const identity = await getIdentity();
    if (!identity) return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });

    await ensureHistoryTable();
    const sql = getSql();
    const requestedId = new URL(request.url).searchParams.get("id");
    if (requestedId) {
      if (!/^\d+$/.test(requestedId)) return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
      const rows = identity.access.role === "admin"
        ? await sql`
            SELECT h.id, h.auth_user_id, h.file_name, h.export_type, h.period_label,
                   h.file_size_bytes, h.preview_json, h.created_at, h.deleted_at,
                   h.trash_expires_at, h.deleted_by, u.display_name
            FROM app.export_history h
            LEFT JOIN app.user_access u ON u.auth_user_id = h.auth_user_id
            WHERE h.id = ${requestedId}
            LIMIT 1
          `
        : await sql`
            SELECT id, auth_user_id, file_name, export_type, period_label,
                   file_size_bytes, preview_json, created_at, deleted_at,
                   trash_expires_at, deleted_by, NULL::TEXT AS display_name
            FROM app.export_history
            WHERE id = ${requestedId} AND auth_user_id = ${identity.user.id}
            LIMIT 1
          `;
      if (rows.length === 0) return NextResponse.json({ error: "Fichier introuvable." }, { status: 404 });
      const entry = rows[0] as Record<string, unknown>;
      return NextResponse.json({ entry: mapEntry(entry), apercu: entry.preview_json ?? null });
    }
    const entries = identity.access.role === "admin"
      ? await sql`
          SELECT h.id, h.auth_user_id, h.file_name, h.export_type, h.period_label,
                 h.file_size_bytes, h.preview_json, h.created_at, h.deleted_at,
                 h.trash_expires_at, h.deleted_by, u.display_name
          FROM app.export_history h
          LEFT JOIN app.user_access u ON u.auth_user_id = h.auth_user_id
          WHERE h.deleted_at IS NULL
          ORDER BY h.created_at DESC
          LIMIT 500
        `
      : await sql`
          SELECT id, auth_user_id, file_name, export_type, period_label,
                 file_size_bytes, preview_json, created_at, deleted_at,
                 trash_expires_at, deleted_by, NULL::TEXT AS display_name
          FROM app.export_history
          WHERE auth_user_id = ${identity.user.id} AND deleted_at IS NULL
          ORDER BY created_at DESC
          LIMIT 200
        `;
    const trashEntries = identity.access.role === "admin"
      ? await sql`
          SELECT h.id, h.auth_user_id, h.file_name, h.export_type, h.period_label,
                 h.file_size_bytes, h.preview_json, h.created_at, h.deleted_at,
                 h.trash_expires_at, h.deleted_by, u.display_name
          FROM app.export_history h
          LEFT JOIN app.user_access u ON u.auth_user_id = h.auth_user_id
          WHERE h.deleted_at IS NOT NULL
          ORDER BY h.deleted_at DESC
          LIMIT 500
        `
      : await sql`
          SELECT id, auth_user_id, file_name, export_type, period_label,
                 file_size_bytes, preview_json, created_at, deleted_at,
                 trash_expires_at, deleted_by, NULL::TEXT AS display_name
          FROM app.export_history
          WHERE auth_user_id = ${identity.user.id} AND deleted_at IS NOT NULL
          ORDER BY deleted_at DESC
          LIMIT 200
        `;
    const trashScope = identity.access.role === "admin" ? "global" : `user:${identity.user.id}`;
    const trashStateRows = await sql`
      SELECT 1
      FROM app.export_history_trash_state
      WHERE scope_key = ${trashScope}
      LIMIT 1
    `;
    const sizeRows = await sql`SELECT pg_database_size(current_database()) AS database_bytes`;
    const historySizeRows = await sql`SELECT COALESCE(SUM(file_size_bytes), 0) AS history_bytes FROM app.export_history WHERE deleted_at IS NULL`;
    const trashSizeRows = await sql`SELECT COALESCE(SUM(file_size_bytes), 0) AS trash_bytes FROM app.export_history WHERE deleted_at IS NOT NULL`;
    const countRows = await sql`SELECT COUNT(*) AS total_entries FROM app.export_history WHERE deleted_at IS NULL`;
    const trashCountRows = await sql`SELECT COUNT(*) AS trash_entries FROM app.export_history WHERE deleted_at IS NOT NULL`;
    const documentCountRows = await sql`
      SELECT COUNT(DISTINCT COALESCE(NULLIF(period_label, ''), file_name)) AS document_count
      FROM app.export_history
      WHERE deleted_at IS NULL
    `;
    const cleanupCutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const cleanupRows = identity.access.role === "admin"
      ? await sql`
          SELECT id, file_name, export_type, period_label, file_size_bytes, created_at
          FROM app.export_history
          WHERE deleted_at IS NULL AND created_at < ${cleanupCutoff}
          ORDER BY created_at ASC
          LIMIT 100
        `
      : [];
    const cleanupSummaryRows = identity.access.role === "admin"
      ? await sql`
          SELECT COUNT(*) AS cleanup_count, COALESCE(SUM(file_size_bytes), 0) AS cleanup_bytes
          FROM app.export_history
          WHERE deleted_at IS NULL AND created_at < ${cleanupCutoff}
        `
      : [];
    const databaseBytes = numberValue((sizeRows[0] as Record<string, unknown>)?.database_bytes);
    const historyBytes = numberValue((historySizeRows[0] as Record<string, unknown>)?.history_bytes);
    const trashBytes = numberValue((trashSizeRows[0] as Record<string, unknown>)?.trash_bytes);
    const totalEntries = numberValue((countRows[0] as Record<string, unknown>)?.total_entries);
    const trashCount = numberValue((trashCountRows[0] as Record<string, unknown>)?.trash_entries);
    const documentCount = numberValue((documentCountRows[0] as Record<string, unknown>)?.document_count);
    const storagePercent = Math.min(100, (databaseBytes / STORAGE_LIMIT_BYTES) * 100);

    return NextResponse.json({
      entries: entries.map((entry) => mapEntry(entry as Record<string, unknown>)),
      trashEntries: trashEntries.map((entry) => mapEntry(entry as Record<string, unknown>)),
      trashCount,
      trashAvailable: trashStateRows.length > 0,
      storage: {
        databaseBytes,
        historyBytes,
        limitBytes: STORAGE_LIMIT_BYTES,
        percent: storagePercent,
        availableBytes: Math.max(0, STORAGE_LIMIT_BYTES - databaseBytes),
        availablePercent: Math.max(0, 100 - storagePercent),
        trashBytes,
      },
      totalEntries,
      documentCount,
      role: identity.access.role,
      canDeleteHistory: identity.access.role === "admin" || identity.access.canDeleteHistory,
      cleanup: {
        cutoff: cleanupCutoff,
        count: numberValue((cleanupSummaryRows[0] as Record<string, unknown>)?.cleanup_count),
        estimatedBytes: numberValue((cleanupSummaryRows[0] as Record<string, unknown>)?.cleanup_bytes),
        entries: cleanupRows.map((entry) => ({
          id: String(entry.id),
          fileName: String(entry.file_name),
          exportType: String(entry.export_type),
          periodLabel: entry.period_label ? String(entry.period_label) : null,
          fileSizeBytes: numberValue(entry.file_size_bytes),
          createdAt: new Date(String(entry.created_at)).toISOString(),
        })),
      },
    });
  } catch (error) {
    console.error("Lecture de l'historique impossible", error);
    return NextResponse.json({ error: "L'historique n'a pas pu être chargé." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const originError = rejectCrossOriginRequest(request);
    if (originError) return originError;

    const identity = await getIdentity();
    if (!identity) return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });

    const body = (await request.json()) as {
      fileName?: string;
      exportType?: string;
      periodLabel?: string;
      fileSizeBytes?: number;
      apercu?: unknown;
    };
    const fileName = body.fileName?.trim();
    const exportType = body.exportType?.trim();
    const periodLabel = body.periodLabel?.trim() ?? "";
    const fileSizeBytes = numberValue(body.fileSizeBytes);
    const apercu = sanitizePreview(body.apercu);
    const serializedPreview = serializePreview(apercu);
    if (
      !fileName ||
      !exportType ||
      fileName.length > 255 ||
      exportType.length > 80 ||
      periodLabel.length > 120 ||
      fileSizeBytes > MAX_RECORDED_FILE_SIZE_BYTES
    ) {
      return NextResponse.json({ error: "Les données de l’export sont invalides ou trop volumineuses." }, { status: 400 });
    }

    await ensureHistoryTable();
    const sql = getSql();
    await sql`
      INSERT INTO app.export_history (auth_user_id, file_name, export_type, period_label, file_size_bytes, preview_json)
      VALUES (${identity.user.id}, ${fileName}, ${exportType}, ${periodLabel || null}, ${fileSizeBytes}, ${serializedPreview}::jsonb)
    `;
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Enregistrement de l'export impossible", error);
    return NextResponse.json({ error: "L'export n'a pas pu être ajouté à l'historique." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const originError = rejectCrossOriginRequest(request);
    if (originError) return originError;

    const identity = await getIdentity();
    if (!identity) return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });

    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    if (!id || !/^\d+$/.test(id)) return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });

    await ensureHistoryTable();
    const sql = getSql();
    if (identity.access.role !== "admin" && !identity.access.canDeleteHistory) {
      return NextResponse.json({ error: "La suppression de l'historique n'est pas autorisée pour ce compte." }, { status: 403 });
    }

    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    if (identity.access.role === "admin") {
      await sql`
        UPDATE app.export_history
        SET deleted_at = NOW(), trash_expires_at = ${expiresAt}, deleted_by = ${identity.user.id}
        WHERE id = ${id} AND deleted_at IS NULL
      `;
    } else {
      await sql`
        UPDATE app.export_history
        SET deleted_at = NOW(), trash_expires_at = ${expiresAt}, deleted_by = ${identity.user.id}
        WHERE id = ${id} AND auth_user_id = ${identity.user.id} AND deleted_at IS NULL
      `;
    }
    const trashScope = identity.access.role === "admin" ? "global" : `user:${identity.user.id}`;
    await sql`
      INSERT INTO app.export_history_trash_state (scope_key)
      VALUES (${trashScope})
      ON CONFLICT (scope_key) DO NOTHING
    `;
    return NextResponse.json({ ok: true, action: "trash", expiresAt });
  } catch (error) {
    console.error("Suppression de l'export impossible", error);
    return NextResponse.json({ error: "L'entrée n'a pas pu être supprimée." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const originError = rejectCrossOriginRequest(request);
    if (originError) return originError;

    const identity = await getIdentity();
    if (!identity) return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    if (identity.access.role !== "admin" && !identity.access.canDeleteHistory) {
      return NextResponse.json({ error: "La gestion de la corbeille n'est pas autorisée pour ce compte." }, { status: 403 });
    }

    const body = (await request.json()) as { id?: string; action?: "restore" | "permanent" };
    const id = body.id?.trim();
    if (!id || !/^\d+$/.test(id)) return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
    if (body.action !== "restore" && body.action !== "permanent") {
      return NextResponse.json({ error: "Action de corbeille invalide." }, { status: 400 });
    }

    await ensureHistoryTable();
    const sql = getSql();

    if (body.action === "restore") {
      if (identity.access.role === "admin") {
        await sql`UPDATE app.export_history SET deleted_at = NULL, trash_expires_at = NULL, deleted_by = NULL WHERE id = ${id} AND deleted_at IS NOT NULL`;
      } else {
        await sql`UPDATE app.export_history SET deleted_at = NULL, trash_expires_at = NULL, deleted_by = NULL WHERE id = ${id} AND auth_user_id = ${identity.user.id} AND deleted_at IS NOT NULL`;
      }
      return NextResponse.json({ ok: true, action: "restore" });
    }

    if (identity.access.role === "admin") {
      await sql`DELETE FROM app.export_history WHERE id = ${id}`;
    } else {
      await sql`DELETE FROM app.export_history WHERE id = ${id} AND auth_user_id = ${identity.user.id}`;
    }
    return NextResponse.json({ ok: true, action: "permanent" });
  } catch (error) {
    console.error("Gestion de la corbeille impossible", error);
    return NextResponse.json({ error: "La corbeille n'a pas pu être mise à jour." }, { status: 500 });
  }
}
