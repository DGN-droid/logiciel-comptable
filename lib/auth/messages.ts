type AuthContext = "sign-in" | "sign-up";

function errorText(error: unknown) {
  if (!error || typeof error !== "object") return "";
  const candidate = error as {
    message?: unknown;
    code?: unknown;
    status?: unknown;
    statusCode?: unknown;
    body?: { message?: unknown; code?: unknown; error?: unknown } | string;
  };
  const body = typeof candidate.body === "string"
    ? candidate.body
    : JSON.stringify(candidate.body ?? "");
  return [
    String(candidate.code ?? ""),
    String(candidate.message ?? ""),
    String(candidate.status ?? ""),
    String(candidate.statusCode ?? ""),
    body,
    String(error),
  ].join(" ").toLowerCase();
}

export function messageErreurAuth(error: unknown, context: AuthContext) {
  const text = errorText(error);

  if (
    text.includes("user already exists") ||
    text.includes("email already exists") ||
    text.includes("already exists") ||
    text.includes("duplicate")
  ) {
    return "Un compte existe déjà avec cette adresse e-mail. Utilisez la page de connexion.";
  }

  if (text.includes("invalid email or password") || text.includes("invalid credentials")) {
    return "L’adresse e-mail ou le mot de passe est incorrect.";
  }

  if (text.includes("invalid email") || text.includes("email address is invalid")) {
    return "Cette adresse e-mail n’est pas valide.";
  }

  if (
    text.includes("invalid origin") ||
    text.includes("origin is not allowed") ||
    text.includes("trusted domain") ||
    text.includes("redirect uri") ||
    text.includes("redirect url")
  ) {
    return "Ce domaine n’est pas autorisé par le service d’authentification. Vérifiez que l’adresse du site est autorisée dans les paramètres.";
  }

  if (text.includes("missing required config") || text.includes("cookie secret")) {
    return "La configuration d’authentification est incomplète sur le serveur. Vérifiez les variables Vercel.";
  }

  if (text.includes("invalid password") || text.includes("password is too short")) {
    return "Le mot de passe ne respecte pas les critères de sécurité requis.";
  }

  if (text.includes("too many requests") || text.includes("rate limit")) {
    return "Trop de tentatives. Attendez quelques instants avant de réessayer.";
  }

  if (
    text.includes("network") ||
    text.includes("fetch") ||
    text.includes("bad gateway") ||
    text.includes("upstream") ||
    text.includes("502")
  ) {
    return "Le service d’authentification est momentanément indisponible. Réessayez dans quelques instants.";
  }

  return context === "sign-up"
    ? "La création du compte n’a pas pu aboutir. Vérifiez les informations saisies."
    : "La connexion n’a pas pu aboutir. Vérifiez vos identifiants.";
}
