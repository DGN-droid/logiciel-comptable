import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { auth } from "@/lib/auth/server";
import { getUserAccess } from "@/lib/auth/access";
import { REGLES_MAJORATION_PAR_DEFAUT, ReglesMajoration } from "@/lib/calcul-hs/regles-majoration";
import { rejectCrossOriginRequest } from "@/lib/auth/request-security";

function getSql() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL est manquante.");
  return neon(databaseUrl);
}

async function ensureRulesTable() {
  const sql = getSql();
  await sql`CREATE SCHEMA IF NOT EXISTS app`;
  await sql`
    CREATE TABLE IF NOT EXISTS app.majoration_rules (
      id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      seuil_heures_tranche_1_jour_ouvre NUMERIC NOT NULL,
      taux_jour_ouvre_tranche_1 NUMERIC NOT NULL,
      taux_jour_ouvre_tranche_2 NUMERIC NOT NULL,
      taux_nuit_ouvre NUMERIC NOT NULL,
      taux_jour_ferie NUMERIC NOT NULL,
      taux_nuit_ferie NUMERIC NOT NULL,
      libelle_version TEXT NOT NULL,
      date_effet DATE NOT NULL,
      updated_by TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    INSERT INTO app.majoration_rules (
      id, seuil_heures_tranche_1_jour_ouvre, taux_jour_ouvre_tranche_1,
      taux_jour_ouvre_tranche_2, taux_nuit_ouvre, taux_jour_ferie,
      taux_nuit_ferie, libelle_version, date_effet
    ) VALUES (
      1, ${REGLES_MAJORATION_PAR_DEFAUT.seuilHeuresTranche1JourOuvre},
      ${REGLES_MAJORATION_PAR_DEFAUT.tauxJourOuvreTranche1},
      ${REGLES_MAJORATION_PAR_DEFAUT.tauxJourOuvreTranche2},
      ${REGLES_MAJORATION_PAR_DEFAUT.tauxNuitOuvre},
      ${REGLES_MAJORATION_PAR_DEFAUT.tauxJourFerie},
      ${REGLES_MAJORATION_PAR_DEFAUT.tauxNuitFerie},
      ${REGLES_MAJORATION_PAR_DEFAUT.libelleVersion},
      ${REGLES_MAJORATION_PAR_DEFAUT.dateEffet}
    ) ON CONFLICT (id) DO NOTHING
  `;
}

function toRules(row: Record<string, unknown>): ReglesMajoration {
  return {
    seuilHeuresTranche1JourOuvre: Number(row.seuil_heures_tranche_1_jour_ouvre),
    tauxJourOuvreTranche1: Number(row.taux_jour_ouvre_tranche_1),
    tauxJourOuvreTranche2: Number(row.taux_jour_ouvre_tranche_2),
    tauxNuitOuvre: Number(row.taux_nuit_ouvre),
    tauxJourFerie: Number(row.taux_jour_ferie),
    tauxNuitFerie: Number(row.taux_nuit_ferie),
    libelleVersion: String(row.libelle_version),
    dateEffet: String(row.date_effet).slice(0, 10),
  };
}

async function currentUser() {
  const { data: session } = await auth.getSession();
  const user = session?.user;
  if (!user?.id) return null;
  const access = await getUserAccess(user.id);
  if (!access?.isActive) return null;
  return { user, access };
}

export async function GET() {
  try {
    if (!(await currentUser())) {
      return NextResponse.json({ error: "Accès non autorisé." }, { status: 403 });
    }
    await ensureRulesTable();
    const sql = getSql();
    const rows = await sql`SELECT * FROM app.majoration_rules WHERE id = 1`;
    return NextResponse.json({ regles: toRules(rows[0] as Record<string, unknown>) });
  } catch (error) {
    console.error("Lecture des règles de majoration impossible", error);
    return NextResponse.json({ error: "Les règles n'ont pas pu être chargées." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const originError = rejectCrossOriginRequest(request);
    if (originError) return originError;

    const identity = await currentUser();
    if (!identity || identity.access.role !== "admin") {
      return NextResponse.json({ error: "Seul un administrateur peut modifier ces règles." }, { status: 403 });
    }

    const body = (await request.json()) as Partial<ReglesMajoration>;
    const numericValues = [
      body.seuilHeuresTranche1JourOuvre,
      body.tauxJourOuvreTranche1,
      body.tauxJourOuvreTranche2,
      body.tauxNuitOuvre,
      body.tauxJourFerie,
      body.tauxNuitFerie,
    ];
    const dateEffetValide =
      typeof body.dateEffet === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(body.dateEffet) &&
      !Number.isNaN(Date.parse(`${body.dateEffet}T00:00:00Z`));

    if (
      numericValues.some((value) => typeof value !== "number" || !Number.isFinite(value) || value < 0) ||
      Number(body.seuilHeuresTranche1JourOuvre) > 168 ||
      numericValues.slice(1).some((value) => (value as number) > 100) ||
      !body.libelleVersion?.trim() ||
      body.libelleVersion.trim().length > 80 ||
      !dateEffetValide
    ) {
      return NextResponse.json({ error: "Les valeurs de la règle sont invalides." }, { status: 400 });
    }

    await ensureRulesTable();
    const sql = getSql();
    const rows = await sql`
      UPDATE app.majoration_rules SET
        seuil_heures_tranche_1_jour_ouvre = ${body.seuilHeuresTranche1JourOuvre},
        taux_jour_ouvre_tranche_1 = ${body.tauxJourOuvreTranche1},
        taux_jour_ouvre_tranche_2 = ${body.tauxJourOuvreTranche2},
        taux_nuit_ouvre = ${body.tauxNuitOuvre},
        taux_jour_ferie = ${body.tauxJourFerie},
        taux_nuit_ferie = ${body.tauxNuitFerie},
        libelle_version = ${body.libelleVersion.trim()},
        date_effet = ${body.dateEffet},
        updated_by = ${identity.user.id},
        updated_at = NOW()
      WHERE id = 1
      RETURNING *
    `;

    return NextResponse.json({ regles: toRules(rows[0] as Record<string, unknown>) });
  } catch (error) {
    console.error("Modification des règles de majoration impossible", error);
    return NextResponse.json({ error: "Les règles n'ont pas pu être enregistrées." }, { status: 500 });
  }
}
