import "server-only";

import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { neon } from "@neondatabase/serverless";

export const MAX_FILE_SIZE_BYTES = 250 * 1024 * 1024;

export type NeonSql = ReturnType<typeof neon>;

export interface FileRecord {
  id: string;
  authUserId: string;
  companyId: string | null;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  objectKey: string;
  category: string;
  status: "pending" | "uploaded" | "failed";
}

function requiredEnvironment(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} est manquante.`);
  return value;
}

export function getStorageBucket() {
  return requiredEnvironment("NEON_FILE_BUCKET");
}

export function getSql() {
  return neon(requiredEnvironment("DATABASE_URL"));
}

function getStorageClient() {
  return new S3Client({
    region: requiredEnvironment("AWS_REGION"),
    endpoint: requiredEnvironment("AWS_ENDPOINT_URL_S3"),
    forcePathStyle: true,
    credentials: {
      accessKeyId: requiredEnvironment("AWS_ACCESS_KEY_ID"),
      secretAccessKey: requiredEnvironment("AWS_SECRET_ACCESS_KEY"),
    },
  });
}

export function sanitizeFilePart(value: string, fallback: string) {
  const cleaned = value
    .normalize("NFKC")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 120);
  return cleaned || fallback;
}

export function normalizeCategory(value: unknown) {
  const category = sanitizeFilePart(String(value ?? "exports"), "exports").toLowerCase();
  return ["imports", "exports", "bilans", "paie", "autres"].includes(category) ? category : "autres";
}

export async function ensureFileTable(sql: any) {
  await sql`CREATE SCHEMA IF NOT EXISTS app`;
  await sql`CREATE TABLE IF NOT EXISTS app.file_records (
    id UUID PRIMARY KEY,
    auth_user_id TEXT NOT NULL,
    company_id TEXT,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size_bytes BIGINT NOT NULL DEFAULT 0,
    object_key TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    uploaded_at TIMESTAMPTZ
  )`;
  await sql`CREATE INDEX IF NOT EXISTS file_records_user_date ON app.file_records (auth_user_id, created_at DESC)`;
  await sql`CREATE INDEX IF NOT EXISTS file_records_company_date ON app.file_records (company_id, created_at DESC)`;
}

export function buildObjectKey({
  fileId,
  userId,
  companyId,
  category,
  fileName,
}: {
  fileId: string;
  userId: string;
  companyId?: string | null;
  category: string;
  fileName: string;
}) {
  const now = new Date();
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const companyPart = sanitizeFilePart(companyId ?? "sans-entreprise", "sans-entreprise");
  const userPart = sanitizeFilePart(userId, "utilisateur");
  const filePart = sanitizeFilePart(fileName, "fichier");
  return `entreprises/${companyPart}/utilisateurs/${userPart}/${category}/${year}/${month}/${fileId}-${filePart}`;
}

export async function createUploadUrl({
  fileId,
  objectKey,
  fileName,
  mimeType,
}: {
  fileId: string;
  objectKey: string;
  fileName: string;
  mimeType: string;
}) {
  const client = getStorageClient();
  const uploadUrl = await getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: getStorageBucket(),
      Key: objectKey,
      ContentType: mimeType,
    }),
    { expiresIn: 900 },
  );
  return uploadUrl;
}

export async function confirmUploadedObject(objectKey: string) {
  const client = getStorageClient();
  await client.send(new HeadObjectCommand({ Bucket: getStorageBucket(), Key: objectKey }));
}

export async function createDownloadUrl(objectKey: string, fileName: string) {
  const client = getStorageClient();
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: getStorageBucket(),
      Key: objectKey,
      ResponseContentDisposition: `inline; filename="${sanitizeFilePart(fileName, "fichier")}"`,
    }),
    { expiresIn: 300 },
  );
}
