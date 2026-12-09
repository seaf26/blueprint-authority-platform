import type { PreviewLoginRole } from "../../server/auth/preview-login.mjs";

export type LoginResult = { ok: true } | { ok: false; reason: "credentials" | "unavailable" };

export type SecondStepResult =
  | { ok: true }
  | { ok: false; reason: "credentials" | "code" | "unavailable" }
  | { ok: false; reason: "rate-limited"; retryAfter: number }
  | { ok: false; reason: "code-needed"; challengeId: string; expiresInSeconds: number; resendAfterSeconds: number };

export function submitLoginCredentials(
  fetcher: (url: string, options: RequestInit) => Promise<Response>,
  email: string,
  password: string,
  second?: { challengeId: string; code: string },
): Promise<SecondStepResult>;

export function submitPreviewRoleLogin(
  fetcher: (url: string, options: RequestInit) => Promise<Response>,
  role: PreviewLoginRole,
): Promise<LoginResult>;
