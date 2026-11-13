/**
 * Send credentials to the same-origin Next.js BFF, which performs the
 * Passport exchange and stores tokens server-side.
 *
 * @param {(url: string, options: RequestInit) => Promise<Response>} fetcher
 * @param {string} email
 * @param {string} password
 * @returns {Promise<{ok: true} | {ok: false, reason: "credentials" | "unavailable"}>}
 */
export async function submitLoginCredentials(fetcher, email, password) {
  try {
    const response = await fetcher("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    if (response.ok) return { ok: true };
    if (response.status === 400 || response.status === 401) return { ok: false, reason: "credentials" };

    return { ok: false, reason: "unavailable" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * Ask the server to sign in using a configured synthetic preview role.
 * Role identifiers are the only identity data sent by the browser.
 *
 * @param {(url: string, options: RequestInit) => Promise<Response>} fetcher
 * @param {"contractor" | "qualified-contractor" | "committee" | "owner" | "design-consultant" | "design-project-director" | "design-document-controller" | "design-owner-reviewer" | "design-owner-ceo" | "design-owner-document-controller" | "site-consultant"} role
 * @returns {Promise<{ok: true} | {ok: false, reason: "credentials" | "unavailable"}>}
 */
export async function submitPreviewRoleLogin(fetcher, role) {
  try {
    const response = await fetcher("/api/auth/preview-login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });

    if (response.ok) return { ok: true };
    if (response.status === 400 || response.status === 401) return { ok: false, reason: "credentials" };

    return { ok: false, reason: "unavailable" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
