import type { PreviewLoginRole } from "../../server/auth/preview-login.mjs";

export type LoginResult = { ok: true } | { ok: false; reason: "credentials" | "unavailable" };

export function submitLoginCredentials(
  fetcher: (url: string, options: RequestInit) => Promise<Response>,
  email: string,
  password: string,
): Promise<LoginResult>;

export function submitPreviewRoleLogin(
  fetcher: (url: string, options: RequestInit) => Promise<Response>,
  role: PreviewLoginRole,
): Promise<LoginResult>;
