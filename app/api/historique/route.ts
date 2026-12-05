import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { auth } from "@/lib/auth/server";
import { getUserAccess } from "@/lib/auth/access";
import { rejectCrossOriginRequest } from "@/lib/auth/request-security";

const STORAGE_LIMIT_BYTES = Number(process.env.HISTORY_STORAGE_LIMIT_BYTES ?? 1073741824);
const MAX_RECORDED_FILE_SIZE_BYTES = 250 * 1024 * 1024;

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
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS export_history_user_date ON app.export_history (auth_user_id, created_at DESC)`;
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

export async function GET() {
  try {
    const identity = await getIdentity();
    if (!identity) return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });

    await ensureHistoryTable();
    const sql = getSql();
    const entries = identity.access.role === "admin"
      ? await sql`
          SELECT h.id, h.auth_user_id, h.file_name, h.export_type, h.period_label,
                 h.file_size_bytes, h.created_at, u.display_name
          FROM app.export_history h
          LEFT JOIN app.user_access u ON u.auth_user_id = h.auth_user_id
          ORDER BY h.created_at DESC
          LIMIT 500
        `
      : await sql`
          SELECT id, auth_user_id, file_name, export_type, period_label,
                 file_size_bytes, created_at, NULL::TEXT AS display_name
          FROM app.export_history
          WHERE auth_user_id = ${identity.user.id}
          ORDER BY created_at DESC
          LIMIT 200
        `;
    const sizeRows = await sql`SELECT pg_database_size(current_database()) AS database_bytes`;
    const historySizeRows = await sql`SELECT COALESCE(SUM(file_size_bytes), 0) AS history_bytes FROM app.export_history`;
    const countRows = await sql`SELECT COUNT(*) AS total_entries FROM app.export_history`;
    const documentCountRows = await sql`
      SELECT COUNT(DISTINCT COALESCE(NULLIF(period_label, ''), file_name)) AS document_count
      FROM app.export_history
    `;
    const databaseBytes = numberValue((sizeRows[0] as Record<string, unknown>)?.database_bytes);
    const historyBytes = numberValue((historySizeRows[0] as Record<string, unknown>)?.history_bytes);
    const totalEntries = numberValue((countRows[0] as Record<string, unknown>)?.total_entries);
    const documentCount = numberValue((documentCountRows[0] as Record<string, unknown>)?.document_count);
    const storagePercent = Math.min(100, (databaseBytes / STORAGE_LIMIT_BYTES) * 100);

    return NextResponse.json({
      entries: entries.map((entry) => ({
        id: String(entry.id),
        userId: String(entry.auth_user_id),
        userName: entry.display_name ? String(entry.display_name) : null,
        fileName: String(entry.file_name),
        exportType: String(entry.export_type),
        periodLabel: entry.period_label ? String(entry.period_label) : null,
        fileSizeBytes: numberValue(entry.file_size_bytes),
        createdAt: new Date(String(entry.created_at)).toISOString(),
      })),
      storage: {
        databaseBytes,
        historyBytes,
        limitBytes: STORAGE_LIMIT_BYTES,
        percent: storagePercent,
        availableBytes: Math.max(0, STORAGE_LIMIT_BYTES - databaseBytes),
        availablePercent: Math.max(0, 100 - storagePercent),
      },
      totalEntries,
      documentCount,
      role: identity.access.role,
      canDeleteHistory: identity.access.role === "admin" || identity.access.canDeleteHistory,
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
    };
    const fileName = body.fileName?.trim();
    const exportType = body.exportType?.trim();
    const periodLabel = body.periodLabel?.trim() ?? "";
    const fileSizeBytes = numberValue(body.fileSizeBytes);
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
      INSERT INTO app.export_history (auth_user_id, file_name, export_type, period_label, file_size_bytes)
      VALUES (${identity.user.id}, ${fileName}, ${exportType}, ${periodLabel || null}, ${fileSizeBytes})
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

    if (identity.access.role === "admin") {
      await sql`DELETE FROM app.export_history WHERE id = ${id}`;
    } else {
      await sql`DELETE FROM app.export_history WHERE id = ${id} AND auth_user_id = ${identity.user.id}`;
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Suppression de l'export impossible", error);
    return NextResponse.json({ error: "L'entrée n'a pas pu être supprimée." }, { status: 500 });
  }
}
