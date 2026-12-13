export const ADMIN_PERMISSION_KEYS = [
  "dashboard",
  "users_view",
  "users_manage",
  "users_delete",
  "companies_view",
  "companies_assign",
  "history_all",
] as const;

export type AdminPermission = typeof ADMIN_PERMISSION_KEYS[number];
export type AdminPermissions = Record<AdminPermission, boolean>;

export const ADMIN_PERMISSION_DEFINITIONS: Array<{
  key: AdminPermission;
  label: string;
  description: string;
}> = [
  { key: "dashboard", label: "Accéder au dashboard administratif", description: "Voir les indicateurs de la plateforme, les présences et les absences internes." },
  { key: "users_view", label: "Consulter les utilisateurs", description: "Voir les comptes, les statuts, les rôles et la présence du jour." },
  { key: "users_manage", label: "Gérer les utilisateurs", description: "Activer, désactiver ou bannir les comptes utilisateurs." },
  { key: "users_delete", label: "Supprimer les utilisateurs", description: "Supprimer définitivement un compte utilisateur de la plateforme." },
  { key: "companies_view", label: "Consulter les entreprises", description: "Voir la liste des entreprises et les informations autorisées." },
  { key: "companies_assign", label: "Affecter les entreprises", description: "Affecter ou réaffecter une entreprise à un utilisateur." },
  { key: "history_all", label: "Consulter l’historique de toute la plateforme", description: "Voir les fichiers générés pour toutes les entreprises et tous les utilisateurs." },
];

export function permissionsForLevel(level: "consultation" | "gestion" | "complet"): AdminPermissions {
  const permissions = Object.fromEntries(ADMIN_PERMISSION_KEYS.map((key) => [key, false])) as AdminPermissions;
  const granted: AdminPermission[] = level === "consultation"
    ? ["dashboard", "users_view", "companies_view"]
    : level === "gestion"
      ? ["dashboard", "users_view", "users_manage", "users_delete", "companies_view", "companies_assign"]
      : [...ADMIN_PERMISSION_KEYS];
  granted.forEach((key) => { permissions[key] = true; });
  return permissions;
}

export function normalizeAdminPermissions(
  level: "consultation" | "gestion" | "complet",
  value: unknown,
): AdminPermissions {
  const defaults = permissionsForLevel(level);
  if (!value || typeof value !== "object" || Array.isArray(value)) return defaults;
  const source = value as Record<string, unknown>;
  const hasExplicitPermission = ADMIN_PERMISSION_KEYS.some((key) => key in source);
  if (!hasExplicitPermission) return defaults;
  return Object.fromEntries(ADMIN_PERMISSION_KEYS.map((key) => [key, source[key] === true])) as AdminPermissions;
}

