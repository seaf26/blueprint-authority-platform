/**
 * Send credentials to the same-origin Next.js BFF, which performs the
 * Passport exchange and stores tokens server-side. When the person needs the
 * emailed second step (spec 349) the BFF answers 202 with a challenge and no session.
 *
 * @param {(url: string, options: RequestInit) => Promise<Response>} fetcher
 * @param {string} email
 * @param {string} password
 * @param {{challengeId: string, code: string}} [second] Present when finishing the code step.
 * @returns {Promise<{ok: true} | {ok: false, reason: "credentials" | "code" | "unavailable"} | {ok: false, reason: "rate-limited", retryAfter: number} | {ok: false, reason: "code-needed", challengeId: string, expiresInSeconds: number, resendAfterSeconds: number}>}
 */
export async function submitLoginCredentials(fetcher, email, password, second) {
  try {
    const response = await fetcher("/api/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        second ? { email, password, challengeId: second.challengeId, code: second.code } : { email, password },
      ),
    });

    if (response.status === 202) {
      const data = await response.json().catch(() => null);
      if (data?.twoStep === true && typeof data.challengeId === "string") {
        return {
          ok: false,
          reason: "code-needed",
          challengeId: data.challengeId,
          expiresInSeconds: Number(data.expiresInSeconds) || 600,
          resendAfterSeconds: Number(data.resendAfterSeconds) || 60,
        };
      }
      return { ok: false, reason: "unavailable" };
    }
    if (response.ok) return { ok: true };
    if (response.status === 429) {
      const data = await response.json().catch(() => null);
      return { ok: false, reason: "rate-limited", retryAfter: Number(data?.retryAfter) || 60 };
    }
    if (second && response.status === 401) {
      const data = await response.json().catch(() => null);
      return { ok: false, reason: data?.error === "invalid_code" ? "code" : "credentials" };
    }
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
