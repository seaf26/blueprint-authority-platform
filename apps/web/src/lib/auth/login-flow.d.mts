export type LoginResult = { ok: true } | { ok: false; reason: "credentials" | "unavailable" };

export function submitLoginCredentials(
  fetcher: (url: string, options: RequestInit) => Promise<Response>,
  email: string,
  password: string,
): Promise<LoginResult>;
