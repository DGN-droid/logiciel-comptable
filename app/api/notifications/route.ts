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

async function currentUserId() {
  const { data: session } = await auth.getSession();
  const userId = session?.user?.id;
  if (!userId) return null;
  const access = await getUserAccess(userId);
  return access?.isActive ? userId : null;
}

async function ensureNotificationsTable() {
  const sql = getSql();
  await sql`CREATE SCHEMA IF NOT EXISTS app`;
  await sql`
    CREATE TABLE IF NOT EXISTS app.notifications (
      id TEXT PRIMARY KEY,
      recipient_user_id TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      message TEXT NOT NULL,
      read_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS notifications_recipient ON app.notifications (recipient_user_id, created_at DESC)`;
}

export async function GET() {
  try {
    const userId = await currentUserId();
    if (!userId) return NextResponse.json({ notifications: [] }, { status: 401 });
    await ensureNotificationsTable();
    const sql = getSql();
    const rows = await sql`
      SELECT id, type, message, created_at
      FROM app.notifications
      WHERE recipient_user_id = ${userId} AND read_at IS NULL
      ORDER BY created_at DESC
      LIMIT 20
    `;
    return NextResponse.json({ notifications: rows.map((row) => ({
      id: String(row.id),
      type: String(row.type),
      message: String(row.message),
      createdAt: new Date(String(row.created_at)).toISOString(),
    })) });
  } catch (error) {
    console.error("Lecture des notifications impossible", error);
    return NextResponse.json({ notifications: [] }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const originError = rejectCrossOriginRequest(request);
  if (originError) return originError;

  try {
    const userId = await currentUserId();
    if (!userId) return NextResponse.json({ error: "Accès non autorisé." }, { status: 401 });
    const body = await request.json() as { id?: string };
    if (!body.id) return NextResponse.json({ error: "Notification manquante." }, { status: 400 });
    await ensureNotificationsTable();
    const sql = getSql();
    await sql`
      UPDATE app.notifications
      SET read_at = NOW()
      WHERE id = ${body.id} AND recipient_user_id = ${userId}
    `;
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Mise à jour de la notification impossible", error);
    return NextResponse.json({ error: "La notification n'a pas pu être mise à jour." }, { status: 500 });
  }
}
