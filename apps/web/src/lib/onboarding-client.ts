/** Browser helpers for the onboarding screens: CSRF-protected JSON posts to the same-origin BFF. */

export function csrfToken(): string | null {
  const entry = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("blueprint-csrf="));
  if (!entry) return null;
  try {
    return decodeURIComponent(entry.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

export type PostResult = { ok: true; data: unknown } | { ok: false; httpStatus: number; code: string };

export async function postJson(path: string, body?: Record<string, unknown>): Promise<PostResult | "csrf-missing"> {
  const csrf = csrfToken();
  if (!csrf) return "csrf-missing";
  try {
    const response = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = (await response.json().catch(() => ({}))) as { data?: unknown; code?: string; status?: string };
    if (response.ok) return { ok: true, data: result.data ?? null };
    return { ok: false, httpStatus: response.status, code: result.code ?? result.status ?? "REQUEST_FAILED" };
  } catch {
    return { ok: false, httpStatus: 0, code: "NETWORK" };
  }
}

export function formatDate(value: string | null, locale: string): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString(locale === "ar" ? "ar-EG" : "en-GB", { year: "numeric", month: "short", day: "numeric" }) : "—";
}
