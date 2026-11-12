const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function paymentStorageKey(scope: string, fingerprint: string, kind: "command" | "evidence") {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(fingerprint));
  const digestKey = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `blueprint:payments:${scope}:${kind}:${digestKey}`;
}

export async function stablePaymentCommandId(scope: string, fingerprint: string): Promise<string> {
  try {
    const storageKey = await paymentStorageKey(scope, fingerprint, "command");
    const stored = window.sessionStorage.getItem(storageKey);
    if (stored && UUID.test(stored)) return stored;
    const created = crypto.randomUUID();
    window.sessionStorage.setItem(storageKey, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
}

export async function clearPaymentCommandId(scope: string, fingerprint: string) {
  try {
    window.sessionStorage.removeItem(await paymentStorageKey(scope, fingerprint, "command"));
  } catch { /* storage may be unavailable */ }
}

export async function storePaymentEvidenceVersion(scope: string, fingerprint: string, fileVersionId: string) {
  if (!UUID.test(fileVersionId)) return;
  try { window.sessionStorage.setItem(await paymentStorageKey(scope, fingerprint, "evidence"), fileVersionId); } catch { /* storage may be unavailable */ }
}

export async function readPaymentEvidenceVersion(scope: string, fingerprint: string): Promise<string | null> {
  try {
    const value = window.sessionStorage.getItem(await paymentStorageKey(scope, fingerprint, "evidence"));
    return value && UUID.test(value) ? value : null;
  } catch { return null; }
}

export async function clearPaymentEvidenceVersion(scope: string, fingerprint: string) {
  try { window.sessionStorage.removeItem(await paymentStorageKey(scope, fingerprint, "evidence")); } catch { /* storage may be unavailable */ }
}

export function paymentCsrfToken(): string | null {
  return document.cookie.match(/(?:^|;\s*)blueprint-csrf=([^;]+)/)?.[1] ?? null;
}

export function fileFingerprint(file: File): string {
  return JSON.stringify({ name: file.name, size: file.size, lastModified: file.lastModified, type: file.type });
}

export async function fileContentFingerprint(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  const contentHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return JSON.stringify({ name: file.name, size: file.size, type: file.type, contentHash });
}
