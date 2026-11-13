// TEMPORARY: Remove this local-only preview sign-in path when development previews end.
const PREVIEW_LOGIN_EMAILS = Object.freeze({
  "design-consultant": "preview.design-consultant@example.test",
  "design-project-director": "preview.design-project-director@example.test",
  "design-document-controller": "preview.design-document-controller@example.test",
  "design-owner-reviewer": "preview.design-owner-reviewer@example.test",
  "design-owner-ceo": "preview.design-owner-ceo@example.test",
  "design-owner-document-controller": "preview.design-owner-document-controller@example.test",
  "owner-finance": "preview.owner-finance@example.test",
  "owner-technical-evaluator": "preview.owner-technical-evaluator@example.test",
  "platform-tender-operations": "preview.platform-tender-operations@example.test",
  contractor: "preview.contractor@example.test",
  "qualified-contractor": "preview.qualified-contractor@example.test",
  "tender-consultant-evaluator": "preview.tender-consultant@example.test",
  committee: "preview.tender-committee@example.test",
  "site-consultant": "preview.consultant@example.test",
  "site-quantity-surveyor": "preview.qs@example.test",
  "site-resident-engineer": "preview.resident-engineer@example.test",
});
const SYNTHETIC_EMAIL = /^[^\s@]+@(?:[a-z0-9-]+\.)*test$/i;

export function isPreviewLoginEnabled(environment) {
  return (
    environment.NODE_ENV === "development" &&
    environment.LOCAL_PREVIEW_LOGIN_ENABLED === "true" &&
    typeof environment.LOCAL_PREVIEW_LOGIN_PASSWORD === "string" &&
    environment.LOCAL_PREVIEW_LOGIN_PASSWORD.length >= 16
  );
}

export function isLocalPreviewHost(host) {
  if (typeof host !== "string") return false;

  let hostname;
  try {
    hostname = new URL(host.includes("://") ? host : `http://${host}`).hostname.toLowerCase();
  } catch {
    return false;
  }

  return ["localhost", "127.0.0.1", "[::1]", "::1"].includes(hostname) || hostname.endsWith(".test");
}

export function isLocalPreviewApiBase(value) {
  if (typeof value !== "string") return false;

  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    return ["http:", "https:"].includes(url.protocol) && (isLocalPreviewHost(hostname) || hostname.endsWith(".test"));
  } catch {
    return false;
  }
}

function previewEmail(role, environment) {
  if (Object.hasOwn(PREVIEW_LOGIN_EMAILS, role)) return PREVIEW_LOGIN_EMAILS[role];
  if (role === "owner" && typeof environment.LOCAL_PREVIEW_OWNER_EMAIL === "string") {
    const email = environment.LOCAL_PREVIEW_OWNER_EMAIL.trim();
    return SYNTHETIC_EMAIL.test(email) ? email : null;
  }
  return null;
}

export function previewLoginRoles(environment, host) {
  if (
    !isPreviewLoginEnabled(environment) ||
    !isLocalPreviewHost(host) ||
    !isLocalPreviewApiBase(environment.IDENTITY_API_BASE_URL)
  ) {
    return [];
  }

  const roles = previewEmail("owner", environment) ? ["owner"] : [];
  return [...roles, ...Object.keys(PREVIEW_LOGIN_EMAILS)];
}

export function previewLoginCredentials(role, environment, host) {
  if (typeof role !== "string") return null;
  const email = previewEmail(role, environment);
  if (!isPreviewLoginEnabled(environment) || !isLocalPreviewHost(host) || !email) return null;

  return {
    email,
    password: environment.LOCAL_PREVIEW_LOGIN_PASSWORD,
  };
}
