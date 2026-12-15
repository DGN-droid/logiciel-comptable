import { NextResponse } from "next/server";
import { neon } from "@neondatabase/serverless";
import { auth } from "@/lib/auth/server";
import { getUserAccess } from "@/lib/auth/access";
import { hasAdminPermission } from "@/lib/auth/access";
import { rejectCrossOriginRequest } from "@/lib/auth/request-security";

const NIVEAUX_ACCES = ["apercu", "consultation", "gestion"] as const;
type NiveauAccesEntreprise = typeof NIVEAUX_ACCES[number];
const JOURS = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"] as const;

function getSql() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL est manquante.");
  return neon(databaseUrl);
}

async function currentIdentity() {
  const { data: session } = await auth.getSession();
  const user = session?.user;
  if (!user?.id) return null;
  const access = await getUserAccess(user.id);
  if (!access?.isActive) return null;
  return { user, access };
}

async function ensureCompanyAccessTable() {
  const sql = getSql();
  await sql`CREATE SCHEMA IF NOT EXISTS app`;
  await sql`
    CREATE TABLE IF NOT EXISTS app.entreprise_access (
      entreprise_id TEXT PRIMARY KEY,
      nom TEXT NOT NULL,
      secteur TEXT NOT NULL DEFAULT '',
      adresse TEXT NOT NULL DEFAULT '',
      telephone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      postes JSONB NOT NULL DEFAULT '[]'::jsonb,
      agents_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      plannings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      donnees_json JSONB,
      createur_utilisateur_id TEXT NOT NULL,
      utilisateur_assigne_id TEXT,
      niveau_acces TEXT NOT NULL DEFAULT 'gestion',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`ALTER TABLE app.entreprise_access ADD COLUMN IF NOT EXISTS nom TEXT NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE app.entreprise_access ADD COLUMN IF NOT EXISTS secteur TEXT NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE app.entreprise_access ADD COLUMN IF NOT EXISTS adresse TEXT NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE app.entreprise_access ADD COLUMN IF NOT EXISTS telephone TEXT NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE app.entreprise_access ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE app.entreprise_access ADD COLUMN IF NOT EXISTS postes JSONB NOT NULL DEFAULT '[]'::jsonb`;
  await sql`ALTER TABLE app.entreprise_access ADD COLUMN IF NOT EXISTS agents_json JSONB NOT NULL DEFAULT '[]'::jsonb`;
  await sql`ALTER TABLE app.entreprise_access ADD COLUMN IF NOT EXISTS plannings_json JSONB NOT NULL DEFAULT '{}'::jsonb`;
  await sql`ALTER TABLE app.entreprise_access ADD COLUMN IF NOT EXISTS donnees_json JSONB`;
  await sql`ALTER TABLE app.entreprise_access ADD COLUMN IF NOT EXISTS createur_utilisateur_id TEXT NOT NULL DEFAULT 'system'`;
  await sql`ALTER TABLE app.entreprise_access ADD COLUMN IF NOT EXISTS utilisateur_assigne_id TEXT`;
  await sql`ALTER TABLE app.entreprise_access ADD COLUMN IF NOT EXISTS niveau_acces TEXT NOT NULL DEFAULT 'gestion'`;
  await sql`ALTER TABLE app.entreprise_access ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`;
  await sql`ALTER TABLE app.entreprise_access ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`;
  await sql`CREATE INDEX IF NOT EXISTS entreprise_access_assigne ON app.entreprise_access (utilisateur_assigne_id)`;
  await sql`CREATE INDEX IF NOT EXISTS entreprise_access_createur ON app.entreprise_access (createur_utilisateur_id)`;
}

async function ensureDefaultCompany() {
  const sql = getSql();
  await sql`
    INSERT INTO app.entreprise_access (
      entreprise_id, nom, secteur, postes, createur_utilisateur_id, utilisateur_assigne_id, niveau_acces
    ) VALUES (
      'pharmacie-centrale', 'Pharmacie Centrale', 'Pharmacie', '["Vendeur", "Administratif"]'::jsonb, 'system', NULL, 'gestion'
    )
    ON CONFLICT (entreprise_id) DO NOTHING
  `;
}

function companyPayload(row: Record<string, unknown>, identity: Awaited<ReturnType<typeof currentIdentity>>) {
  const adminCanManage = Boolean(identity?.access.isPrimaryAdmin);
  const adminCanViewDetails = Boolean(identity && (identity.access.isPrimaryAdmin || hasAdminPermission(identity.access, "companies_assign")));
  const isAssignedUser = row.utilisateur_assigne_id === identity?.user.id;
  const isCreator = row.createur_utilisateur_id === identity?.user.id;
  const niveauEnregistre = NIVEAUX_ACCES.includes(String(row.niveau_acces) as NiveauAccesEntreprise)
    ? String(row.niveau_acces) as NiveauAccesEntreprise
    : "gestion";
  const niveauAcces: NiveauAccesEntreprise = adminCanManage || isCreator
    ? "gestion"
    : isAssignedUser
      ? niveauEnregistre
      : "apercu";
  const niveauAccesExpose: NiveauAccesEntreprise = adminCanViewDetails ? niveauEnregistre : niveauAcces;
  const canManage = adminCanManage || niveauAcces === "gestion";
  const canViewDetails = adminCanViewDetails || niveauAcces !== "apercu";
  const postes = Array.isArray(row.postes) ? row.postes.filter((poste): poste is string => typeof poste === "string") : [];
  const donneesBrutes = valeurJson(row.donnees_json);
  const agentsBruts = valeurJson(row.agents_json);
  const planningsBruts = valeurJson(row.plannings_json);
  const donnees = canViewDetails && donneesBrutes && typeof donneesBrutes === "object" ? donneesBrutes : null;
  const snapshot = donnees && !Array.isArray(donnees) ? donnees as Record<string, unknown> : null;
  const entrepriseId = String(row.entreprise_id);
  // JSONB est normalement renvoyé comme un objet, mais certaines connexions
  // peuvent renvoyer sa valeur sous forme de texte. Accepter les deux évite
  // de perdre les agents au rechargement de l'entreprise.
  const agentsColonne = normaliserAgents(agentsBruts, entrepriseId);
  const agentsSnapshot = normaliserAgents(snapshot?.agents, entrepriseId);
  const agents = canViewDetails ? (agentsSnapshot.length > 0 ? agentsSnapshot : agentsColonne) : [];
  const plannings = canViewDetails && snapshot?.plannings && typeof snapshot.plannings === "object"
    ? normaliserPlannings(snapshot.plannings, agents)
    : canViewDetails ? normaliserPlannings(planningsBruts, agents) : {};

  return {
    id: entrepriseId,
    nom: String(row.nom),
    secteur: canViewDetails ? String(row.secteur ?? "") : "",
    adresse: canViewDetails ? String(row.adresse ?? "") : "",
    telephone: canViewDetails ? String(row.telephone ?? "") : "",
    email: canViewDetails ? String(row.email ?? "") : "",
    postes: canViewDetails ? postes : [],
    createurUtilisateurId: String(row.createur_utilisateur_id),
    createurNom: row.createur_nom ? String(row.createur_nom) : row.createur_utilisateur_id === "system" ? "Administrateur" : "Utilisateur",
    createurEmail: row.createur_email ? String(row.createur_email) : null,
    utilisateurAssigneId: row.utilisateur_assigne_id ? String(row.utilisateur_assigne_id) : null,
    utilisateurAssigneNom: row.assigne_nom ? String(row.assigne_nom) : null,
    utilisateurAssigneEmail: row.assigne_email ? String(row.assigne_email) : null,
    niveauAcces: niveauAccesExpose,
    peutGerer: canManage,
    peutVoirDetails: canViewDetails,
    agents,
    plannings,
    donnees: canViewDetails ? snapshot : null,
  };
}

function normaliserListeDates(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 500).filter((date): date is string => typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date));
}

function normaliserNomsJoursFeries(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).slice(0, 500).flatMap(([date, nom]) => (
    /^\d{4}-\d{2}-\d{2}$/.test(date) && typeof nom === "string" ? [[date, nom.slice(0, 160)]] : []
  )));
}

function valeurJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function normaliserDonnees(value: unknown, entrepriseId: string) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const agents = normaliserAgents(source.agents, entrepriseId);
  return {
    agents,
    plannings: normaliserPlannings(source.plannings, agents),
    joursFeries: normaliserListeDates(source.joursFeries),
    joursFeriesGouvernement: normaliserListeDates(source.joursFeriesGouvernement),
    nomsJoursFeries: normaliserNomsJoursFeries(source.nomsJoursFeries),
    suivisJours: source.suivisJours && typeof source.suivisJours === "object" && !Array.isArray(source.suivisJours) ? Object.fromEntries(Object.entries(source.suivisJours).slice(0, 30000)) : {},
    notesPeriodes: Array.isArray(source.notesPeriodes) ? source.notesPeriodes.slice(0, 2000) : [],
  };
}

function normaliserAgents(value: unknown, entrepriseId: string) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 15000).flatMap((agent, index) => {
    if (!agent || typeof agent !== "object") return [];
    const source = agent as Record<string, unknown>;
    const nomComplet = String(source.nomComplet ?? "").trim();
    if (!nomComplet) return [];
    const duree = Number(source.dureeReferenceSemaine ?? 40);
    return [{
      id: String(source.id ?? `${entrepriseId}-agent-${index + 1}`).slice(0, 120),
      entrepriseId,
      nomComplet: nomComplet.slice(0, 160),
      matricule: String(source.matricule ?? `IMP-${index + 1}`).slice(0, 80),
      poste: String(source.poste ?? "Administratif").slice(0, 120),
      libelleRegime: String(source.libelleRegime ?? "Standard").slice(0, 160),
      regime: source.regime === "Equivalence" ? "Equivalence" : "Standard",
      dureeReferenceSemaine: Number.isFinite(duree) && duree >= 20 && duree <= 60 ? duree : 40,
      salaireBaseMensuel: typeof source.salaireBaseMensuel === "number" && Number.isFinite(source.salaireBaseMensuel) ? source.salaireBaseMensuel : null,
      primes: Array.isArray(source.primes) ? source.primes.slice(0, 20) : [],
      inclureHeuresSupDansPaie: typeof source.inclureHeuresSupDansPaie === "boolean" ? source.inclureHeuresSupDansPaie : null,
      statut: source.statut === "Inactif" ? "Inactif" : "Actif",
      joursTravail: Array.isArray(source.joursTravail) ? source.joursTravail.filter((jour): jour is string => typeof jour === "string" && JOURS.includes(jour as typeof JOURS[number])) : ["lun", "mar", "mer", "jeu", "ven"],
    }];
  });
}

function normaliserPlannings(value: unknown, agents: Array<{ id: string }>) {
  if (!value || typeof value !== "object") return {};
  const source = value as Record<string, unknown>;
  const ids = new Set(agents.map((agent) => agent.id));
  const result: Record<string, unknown> = {};
  for (const [agentId, planning] of Object.entries(source).slice(0, 15000)) {
    if (!ids.has(agentId) || !planning || typeof planning !== "object") continue;
    const jours: Record<string, unknown> = {};
    for (const jour of JOURS) {
      const jourSource = (planning as Record<string, unknown>)[jour];
      if (!jourSource || typeof jourSource !== "object") continue;
      const sourceJour = jourSource as Record<string, unknown>;
      const creneaux = Array.isArray(sourceJour.creneaux) ? sourceJour.creneaux.slice(0, 30).flatMap((creneau) => {
        if (!creneau || typeof creneau !== "object") return [];
        const sourceCreneau = creneau as Record<string, unknown>;
        const heureDebut = String(sourceCreneau.heureDebut ?? "");
        const heureFin = String(sourceCreneau.heureFin ?? "");
        return /^\d{2}:\d{2}$/.test(heureDebut) && /^\d{2}:\d{2}$/.test(heureFin) ? [{ heureDebut, heureFin }] : [];
      }) : [];
      jours[jour] = { date: String(sourceJour.date ?? ""), creneaux };
    }
    result[agentId] = jours;
  }
  return result;
}

export async function GET() {
  try {
    const identity = await currentIdentity();
    if (identity?.access.role === "admin" && !hasAdminPermission(identity.access, "companies_view")) {
      return NextResponse.json({ error: "Vous n’avez pas le droit de consulter les entreprises administratives." }, { status: 403 });
    }
    if (!identity) return NextResponse.json({ error: "Accès non autorisé." }, { status: 401 });

    await ensureCompanyAccessTable();
    await ensureDefaultCompany();
    const sql = getSql();
    const rows = await sql`
      SELECT e.entreprise_id, e.nom, e.secteur, e.adresse, e.telephone, e.email, e.postes, e.agents_json, e.plannings_json, e.donnees_json,
             e.createur_utilisateur_id, e.utilisateur_assigne_id, e.niveau_acces,
             createur.display_name AS createur_nom,
             createur.email AS createur_email,
             assigne.display_name AS assigne_nom,
             assigne.email AS assigne_email
      FROM app.entreprise_access e
      LEFT JOIN app.user_access createur ON createur.auth_user_id = e.createur_utilisateur_id
      LEFT JOIN app.user_access assigne ON assigne.auth_user_id = e.utilisateur_assigne_id
      ORDER BY e.nom ASC
    `;

    return NextResponse.json({ entreprises: rows.map((row) => companyPayload(row as Record<string, unknown>, identity)) });
  } catch (error) {
    console.error("Lecture des entreprises impossible", error);
    return NextResponse.json({ error: "Les entreprises n'ont pas pu être chargées." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const originError = rejectCrossOriginRequest(request);
  if (originError) return originError;

  try {
    const identity = await currentIdentity();
    if (identity?.access.role === "admin" && !identity.access.isPrimaryAdmin) {
      return NextResponse.json({ error: "Vous n’avez pas le droit de créer une entreprise." }, { status: 403 });
    }
    if (!identity) return NextResponse.json({ error: "Accès non autorisé." }, { status: 401 });

    const body = await request.json() as {
      id?: string;
      nom?: string;
      secteur?: string;
      adresse?: string;
      telephone?: string;
      email?: string;
      postes?: unknown;
      agents?: unknown;
      plannings?: unknown;
      donnees?: unknown;
    };
    const nom = String(body.nom ?? "").trim();
    const secteur = String(body.secteur ?? "").trim();
    if (!nom || !secteur) return NextResponse.json({ error: "Le nom et le secteur de l'entreprise sont obligatoires." }, { status: 400 });

    const entrepriseId = String(body.id ?? `entreprise-${crypto.randomUUID()}`);
    const postes = Array.isArray(body.postes) ? body.postes.filter((poste): poste is string => typeof poste === "string" && poste.trim().length > 0).map((poste) => poste.trim()).slice(0, 100) : [];
    const agents = normaliserAgents(body.agents, entrepriseId);
    const plannings = normaliserPlannings(body.plannings, agents);
    const donnees = normaliserDonnees(body.donnees, entrepriseId) ?? { agents, plannings, joursFeries: [], joursFeriesGouvernement: [], nomsJoursFeries: {}, suivisJours: {}, notesPeriodes: [] };
    // Les agents et les plannings sont déjà stockés dans leurs colonnes dédiées.
    // On évite de les dupliquer dans donnees_json afin que les imports volumineux restent rapides.
    const donneesCompactes = { ...donnees, agents: undefined, plannings: undefined };
    await ensureCompanyAccessTable();
    const sql = getSql();
    const rows = await sql`
      INSERT INTO app.entreprise_access (
        entreprise_id, nom, secteur, adresse, telephone, email, postes, agents_json, plannings_json, donnees_json,
        createur_utilisateur_id, utilisateur_assigne_id, niveau_acces
      ) VALUES (
        ${entrepriseId}, ${nom}, ${secteur}, ${String(body.adresse ?? "").trim()},
        ${String(body.telephone ?? "").trim()}, ${String(body.email ?? "").trim()}, ${JSON.stringify(postes)}::jsonb, ${JSON.stringify(agents)}::jsonb, ${JSON.stringify(plannings)}::jsonb, ${JSON.stringify(donneesCompactes)}::jsonb,
        ${identity.user.id}, ${identity.user.id}, 'gestion'
      )
      RETURNING entreprise_id, nom, secteur, adresse, telephone, email, postes, agents_json, plannings_json, donnees_json,
                createur_utilisateur_id, utilisateur_assigne_id, niveau_acces
    `;
    return NextResponse.json({ entreprise: companyPayload(rows[0] as Record<string, unknown>, identity) }, { status: 201 });
  } catch (error) {
    console.error("Création de l'entreprise impossible", error);
    return NextResponse.json({ error: "L'entreprise n'a pas pu être créée." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const originError = rejectCrossOriginRequest(request);
  if (originError) return originError;

  try {
    const identity = await currentIdentity();
    const body = await request.json() as {
      action?: "affectation" | "donnees";
      entrepriseId?: string;
      utilisateurAssigneId?: string | null;
      niveauAcces?: string;
      agents?: unknown;
      plannings?: unknown;
      donnees?: unknown;
    };
    if (!identity) return NextResponse.json({ error: "Accès non autorisé." }, { status: 401 });
    if (!body.entrepriseId) return NextResponse.json({ error: "Entreprise manquante." }, { status: 400 });
    await ensureCompanyAccessTable();
    const sql = getSql();

    if (body.action === "donnees") {
      const rows = await sql`
        SELECT createur_utilisateur_id, utilisateur_assigne_id, niveau_acces
        FROM app.entreprise_access
        WHERE entreprise_id = ${body.entrepriseId}
        LIMIT 1
      `;
      if (rows.length === 0) return NextResponse.json({ error: "Entreprise introuvable." }, { status: 404 });
      const row = rows[0] as { createur_utilisateur_id: string; utilisateur_assigne_id: string | null; niveau_acces: string };
      const peutEcrire = (identity.access.role === "admin" && identity.access.isPrimaryAdmin)
        || row.createur_utilisateur_id === identity.user.id
        || (row.utilisateur_assigne_id === identity.user.id && row.niveau_acces === "gestion");
      if (!peutEcrire) return NextResponse.json({ error: "Cette entreprise est en consultation seule." }, { status: 403 });
      const donneesSource = body.donnees ?? { agents: body.agents, plannings: body.plannings };
      const donnees = normaliserDonnees(donneesSource, body.entrepriseId);
      if (!donnees) return NextResponse.json({ error: "Les données de l'entreprise sont invalides." }, { status: 400 });
      const donneesJson = JSON.stringify(donnees);
      if (donneesJson.length > 25 * 1024 * 1024) return NextResponse.json({ error: "Les données de l'entreprise sont trop volumineuses." }, { status: 413 });
      await sql`
        UPDATE app.entreprise_access
        SET agents_json = ${JSON.stringify(donnees.agents)}::jsonb,
            plannings_json = ${JSON.stringify(donnees.plannings)}::jsonb,
            donnees_json = ${donneesJson}::jsonb,
            updated_at = NOW()
        WHERE entreprise_id = ${body.entrepriseId}
      `;
      return NextResponse.json({ ok: true });
    }

    if (!identity?.access.role || identity.access.role !== "admin" || !hasAdminPermission(identity.access, "companies_assign")) {
      return NextResponse.json({ error: "Seul l'administrateur peut affecter une entreprise." }, { status: 403 });
    }

    const assigneId = body.utilisateurAssigneId || null;
    const niveauAcces = body.niveauAcces && NIVEAUX_ACCES.includes(body.niveauAcces as NiveauAccesEntreprise)
      ? body.niveauAcces
      : "gestion";
    const previousRows = await sql`
      SELECT nom, createur_utilisateur_id, utilisateur_assigne_id
      FROM app.entreprise_access
      WHERE entreprise_id = ${body.entrepriseId}
      LIMIT 1
    `;
    if (previousRows.length === 0) return NextResponse.json({ error: "Entreprise introuvable." }, { status: 404 });
    if (assigneId) {
      const users = await sql`
        SELECT auth_user_id FROM app.user_access
        WHERE auth_user_id = ${assigneId} AND status = 'active' AND is_active = TRUE
        LIMIT 1
      `;
      if (users.length === 0) return NextResponse.json({ error: "L'utilisateur choisi n'est pas actif." }, { status: 400 });
    }

    const rows = await sql`
      UPDATE app.entreprise_access
      SET utilisateur_assigne_id = ${assigneId}, niveau_acces = ${niveauAcces}, updated_at = NOW()
      WHERE entreprise_id = ${body.entrepriseId}
      RETURNING entreprise_id
    `;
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
    const previous = previousRows[0] as { nom: string; createur_utilisateur_id: string; utilisateur_assigne_id: string | null };
    const recipients = Array.from(new Set([previous.createur_utilisateur_id, previous.utilisateur_assigne_id, assigneId].filter((id): id is string => Boolean(id) && id !== "system" && id !== identity.user.id)));
    const accessLabel = niveauAcces === "apercu" ? "aperçu" : niveauAcces === "consultation" ? "consultation" : "gestion";
    for (const recipientId of recipients) {
      await sql`
        INSERT INTO app.notifications (id, recipient_user_id, type, message)
        VALUES (${crypto.randomUUID()}, ${recipientId}, 'info', ${`Votre niveau d’accès pour « ${previous.nom} » est maintenant : ${accessLabel}.`})
      `;
    }
    if (rows.length === 0) return NextResponse.json({ error: "Entreprise introuvable." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Affectation de l'entreprise impossible", error);
    return NextResponse.json({ error: "L'affectation n'a pas pu être enregistrée." }, { status: 500 });
  }
}
