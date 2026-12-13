import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { getUserAccess } from "@/lib/auth/access";
import { rejectCrossOriginRequest } from "@/lib/auth/request-security";
import {
  buildObjectKey,
  confirmUploadedObject,
  createDownloadUrl,
  createUploadUrl,
  ensureFileTable,
  getSql,
  MAX_FILE_SIZE_BYTES,
  normalizeCategory,
} from "@/lib/stockage-neon";

async function getIdentity() {
  const { data: session } = await auth.getSession();
  const user = session?.user;
  if (!user?.id) return null;
  const access = await getUserAccess(user.id);
  return access?.isActive ? { user, access } : null;
}

async function canUseCompany(sql: any, userId: string, role: "admin" | "user", companyId: string, write: boolean) {
  if (role === "admin") return true;
  const rows = await sql`SELECT createur_utilisateur_id, utilisateur_assigne_id, niveau_acces FROM app.entreprise_access WHERE entreprise_id = ${companyId} LIMIT 1`;
  const company = rows[0] as { createur_utilisateur_id?: string; utilisateur_assigne_id?: string | null; niveau_acces?: string } | undefined;
  if (!company) return false;
  if (company.createur_utilisateur_id === userId) return true;
  if (company.utilisateur_assigne_id !== userId) return false;
  return write ? company.niveau_acces === "gestion" : ["apercu", "consultation", "gestion"].includes(String(company.niveau_acces));
}

export async function POST(request: Request) {
  try {
    const originError = rejectCrossOriginRequest(request);
    if (originError) return originError;
    const identity = await getIdentity();
    if (!identity) return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    const body = (await request.json()) as { fileName?: string; mimeType?: string; fileSizeBytes?: number; companyId?: string; category?: string };
    const fileName = body.fileName?.trim();
    const mimeType = body.mimeType?.trim() || "application/octet-stream";
    const fileSizeBytes = Number(body.fileSizeBytes ?? 0);
    if (!fileName || fileName.length > 255 || !Number.isFinite(fileSizeBytes) || fileSizeBytes < 0 || fileSizeBytes > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json({ error: "Le fichier est invalide ou trop volumineux." }, { status: 400 });
    }

    const sql = getSql();
    await ensureFileTable(sql);
    if (body.companyId && !(await canUseCompany(sql, identity.user.id, identity.access.role, body.companyId, true))) {
      return NextResponse.json({ error: "Vous n'avez pas le droit d'ajouter un fichier à cette entreprise." }, { status: 403 });
    }
    const fileId = crypto.randomUUID();
    const category = normalizeCategory(body.category);
    const objectKey = buildObjectKey({ fileId, userId: identity.user.id, companyId: body.companyId, category, fileName });
    await sql`INSERT INTO app.file_records (id, auth_user_id, company_id, file_name, mime_type, file_size_bytes, object_key, category, status) VALUES (${fileId}::uuid, ${identity.user.id}, ${body.companyId ?? null}, ${fileName}, ${mimeType}, ${fileSizeBytes}, ${objectKey}, ${category}, 'pending')`;
    const uploadUrl = await createUploadUrl({ fileId, objectKey, fileName, mimeType });
    return NextResponse.json({ fileId, objectKey, uploadUrl, expiresIn: 900 });
  } catch (error) {
    console.error("Préparation de l'upload impossible", error);
    const message = error instanceof Error ? error.message : "Le stockage des fichiers est indisponible.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const originError = rejectCrossOriginRequest(request);
    if (originError) return originError;
    const identity = await getIdentity();
    if (!identity) return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    const body = (await request.json()) as { fileId?: string };
    if (!body.fileId || !/^[0-9a-f-]{36}$/i.test(body.fileId)) return NextResponse.json({ error: "Fichier invalide." }, { status: 400 });
    const sql = getSql();
    await ensureFileTable(sql);
    const rows = await sql`SELECT id, auth_user_id, object_key FROM app.file_records WHERE id = ${body.fileId}::uuid LIMIT 1`;
    const file = rows[0] as { id: string; auth_user_id: string; object_key: string } | undefined;
    if (!file || (identity.access.role !== "admin" && file.auth_user_id !== identity.user.id)) return NextResponse.json({ error: "Fichier introuvable." }, { status: 404 });
    await confirmUploadedObject(file.object_key);
    await sql`UPDATE app.file_records SET status = 'uploaded', uploaded_at = NOW() WHERE id = ${body.fileId}::uuid`;
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Confirmation de l'upload impossible", error);
    return NextResponse.json({ error: "Le fichier n'a pas pu être confirmé dans le stockage." }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const identity = await getIdentity();
    if (!identity) return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    const fileId = new URL(request.url).searchParams.get("id");
    if (!fileId || !/^[0-9a-f-]{36}$/i.test(fileId)) return NextResponse.json({ error: "Fichier invalide." }, { status: 400 });
    const sql = getSql();
    await ensureFileTable(sql);
    const rows = await sql`SELECT id, auth_user_id, company_id, file_name, object_key, status FROM app.file_records WHERE id = ${fileId}::uuid LIMIT 1`;
    const file = rows[0] as { id: string; auth_user_id: string; company_id: string | null; file_name: string; object_key: string; status: string } | undefined;
    if (!file) return NextResponse.json({ error: "Fichier introuvable." }, { status: 404 });
    const canRead = identity.access.role === "admin" || file.auth_user_id === identity.user.id || (file.company_id ? await canUseCompany(sql, identity.user.id, identity.access.role, file.company_id, false) : false);
    if (!canRead || file.status !== "uploaded") return NextResponse.json({ error: "Vous n'avez pas accès à ce fichier." }, { status: 403 });
    const url = await createDownloadUrl(file.object_key, file.file_name);
    return NextResponse.json({ fileId: file.id, fileName: file.file_name, url, expiresIn: 300 });
  } catch (error) {
    console.error("Création du lien de téléchargement impossible", error);
    return NextResponse.json({ error: "Le lien sécurisé n'a pas pu être créé." }, { status: 500 });
  }
}
