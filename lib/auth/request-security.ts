import { NextResponse } from "next/server";

/**
 * Les routes métier utilisent des cookies de session. On refuse les requêtes
 * mutantes provenant d'une autre origine pour limiter les attaques CSRF.
 * Les clients non navigateur sans en-tête Origin restent compatibles.
 */
export function rejectCrossOriginRequest(request: Request) {
  const originHeader = request.headers.get("origin");
  const refererHeader = request.headers.get("referer");
  if (!originHeader && !refererHeader) {
    return NextResponse.json({ error: "Origine de requête manquante." }, { status: 403 });
  }

  let requestOrigin: string;
  let sourceOrigin: string;
  try {
    requestOrigin = new URL(request.url).origin;
    sourceOrigin = originHeader ? new URL(originHeader).origin : new URL(refererHeader as string).origin;
  } catch {
    return NextResponse.json({ error: "Origine de requête invalide." }, { status: 400 });
  }

  if (sourceOrigin !== requestOrigin) {
    return NextResponse.json({ error: "Requête interdite." }, { status: 403 });
  }

  return null;
}
