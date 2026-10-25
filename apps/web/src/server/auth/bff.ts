import "server-only";

import bffCore from "./bff-core.js";

const { AUTH_TRANSACTION_COOKIE, CSRF_COOKIE, SESSION_COOKIE, authorizationTransactionCookie, browserSessionPayload, clearedAuthorizationTransactionCookie, clearedSessionCookies, internalBffPath, newAuthorizationTransaction, newOpaqueValue, readAuthorizationTransaction, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, sessionCookies, statesMatch } = bffCore;

type PassportTokens = { access_token: string; refresh_token: string; expires_in: number };
type StoredSession = PassportTokens & { access_token_id: string; access_token_expires_at: string; refresh_token_expires_at: string | null };

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be configured.`);
  return value;
}

async function api(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${required("IDENTITY_API_BASE_URL")}${internalBffPath(path)}`, {
    ...init,
    cache: "no-store",
    headers: { "Content-Type": "application/json", "X-Identity-Bff-Secret": required("IDENTITY_ACCESS_BFF_SHARED_SECRET"), ...init.headers },
  });
}

async function passportTokenRequest(body: Record<string, string>): Promise<PassportTokens | null> {
  const response = await fetch(`${required("IDENTITY_API_BASE_URL")}/oauth/token`, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) return null;
  return response.json() as Promise<PassportTokens>;
}

export async function passwordTokens(email: string, password: string): Promise<PassportTokens | null> {
  return passportTokenRequest({ grant_type: "password", client_id: required("PASSPORT_BFF_CLIENT_ID"), client_secret: required("PASSPORT_BFF_CLIENT_SECRET"), username: email, password });
}

export async function authorizationCodeTokens(code: string, verifier: string): Promise<PassportTokens | null> {
  return passportTokenRequest({ grant_type: "authorization_code", client_id: required("PASSPORT_BFF_CLIENT_ID"), client_secret: required("PASSPORT_BFF_CLIENT_SECRET"), redirect_uri: required("PASSPORT_BFF_REDIRECT_URI"), code, code_verifier: verifier });
}

export async function refreshTokens(refreshToken: string): Promise<PassportTokens | null> {
  return passportTokenRequest({ grant_type: "refresh_token", client_id: required("PASSPORT_BFF_CLIENT_ID"), client_secret: required("PASSPORT_BFF_CLIENT_SECRET"), refresh_token: refreshToken });
}

export async function createSession(handle: string, tokens: PassportTokens): Promise<boolean> {
  const response = await api("sessions", { method: "POST", headers: { Authorization: `Bearer ${tokens.access_token}` }, body: JSON.stringify({ opaque_handle: handle, access_token: tokens.access_token, refresh_token: tokens.refresh_token, access_token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString() }) });
  return response.ok;
}

export async function getSessionCredentials(handle: string): Promise<StoredSession | null> {
  const response = await api(`sessions/${encodeURIComponent(handle)}/credentials`);
  if (!response.ok) return null;
  return response.json() as Promise<StoredSession>;
}

function accessTokenId(accessToken: string): string | null {
  const payload = accessToken.split(".")[1];
  if (!payload) return null;
  try { const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); return typeof parsed.jti === "string" ? parsed.jti : null; } catch { return null; }
}

export async function rotateSession(handle: string, expectedRefreshToken: string, tokens: PassportTokens): Promise<boolean> {
  const tokenId = accessTokenId(tokens.access_token);
  if (!tokenId) return false;
  const response = await api(`sessions/${encodeURIComponent(handle)}`, { method: "PUT", body: JSON.stringify({ expected_refresh_token: expectedRefreshToken, access_token_id: tokenId, access_token: tokens.access_token, refresh_token: tokens.refresh_token, access_token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString() }) });
  return response.ok;
}

export async function deleteSession(handle: string): Promise<boolean> { return (await api(`sessions/${encodeURIComponent(handle)}`, { method: "DELETE" })).ok; }
export async function hasSession(handle: string): Promise<boolean> { return (await api(`sessions/${encodeURIComponent(handle)}`)).ok; }

export function authorizationRequest(request: Request): { cookie: ReturnType<typeof authorizationTransactionCookie>; url: URL } {
  const redirectUri = required("PASSPORT_BFF_REDIRECT_URI");
  if (new URL(redirectUri).origin !== new URL(request.url).origin) throw new Error("PASSPORT_BFF_REDIRECT_URI must use the BFF origin.");
  const transaction = newAuthorizationTransaction(required("IDENTITY_ACCESS_BFF_SHARED_SECRET"));
  const params = new URLSearchParams({ client_id: required("PASSPORT_BFF_CLIENT_ID"), redirect_uri: redirectUri, response_type: "code", state: transaction.state, code_challenge: transaction.challenge, code_challenge_method: "S256" });
  return { cookie: authorizationTransactionCookie(transaction.cookieValue), url: new URL(`/oauth/authorize?${params.toString()}`, required("IDENTITY_API_BASE_URL")) };
}

export function authorizationTransactionFrom(request: Request): { state: string; verifier: string } | null {
  return readAuthorizationTransaction(readCookie(request.headers.get("cookie"), AUTH_TRANSACTION_COOKIE), required("IDENTITY_ACCESS_BFF_SHARED_SECRET"));
}

export { AUTH_TRANSACTION_COOKIE, CSRF_COOKIE, SESSION_COOKIE, browserSessionPayload, clearedAuthorizationTransactionCookie, clearedSessionCookies, newOpaqueValue, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, sessionCookies, statesMatch };
