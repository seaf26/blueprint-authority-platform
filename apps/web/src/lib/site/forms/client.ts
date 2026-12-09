"use client";

import type { SiteForm } from "@/lib/site/forms/site-forms";

function csrfToken(): string | null {
  const entry = document.cookie
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith("blueprint-csrf="));
  return entry ? decodeURIComponent(entry.slice("blueprint-csrf=".length)) : null;
}

export type FormCallResult = { ok: true; form: SiteForm } | { ok: false; code: string };

/** A same-origin call to the site-forms routes; returns the form on success or a stable error code. */
export async function siteFormCall(
  method: "POST" | "PUT",
  url: string,
  body: Record<string, unknown>,
): Promise<FormCallResult> {
  try {
    const response = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken() ?? "" },
      body: JSON.stringify(body),
    });
    const payload = (await response.json().catch(() => null)) as {
      status?: string;
      code?: string;
      data?: SiteForm;
    } | null;
    if (response.ok && payload?.data) return { ok: true, form: payload.data };
    return { ok: false, code: payload?.code ?? (response.status === 403 ? "FORBIDDEN" : "REQUEST_FAILED") };
  } catch {
    return { ok: false, code: "REQUEST_FAILED" };
  }
}
