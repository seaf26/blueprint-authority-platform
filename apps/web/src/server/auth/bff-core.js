import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const SESSION_COOKIE = "__Host-blueprint-session";
const CSRF_COOKIE = "blueprint-csrf";
const AUTH_TRANSACTION_COOKIE = "__Host-blueprint-auth-transaction";
/** @type {{ httpOnly: true, secure: true, sameSite: "lax", path: "/" }} */
const sessionOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/" };
/** @type {{ httpOnly: false, secure: true, sameSite: "strict", path: "/" }} */
const csrfOptions = { httpOnly: false, secure: true, sameSite: "strict", path: "/" };
/** @type {{ httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 }} */
const authorizationTransactionOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 };

function newOpaqueValue() { return randomBytes(32).toString("base64url"); }
function sessionCookies(session, csrf) { return { session: { name: SESSION_COOKIE, value: session, options: sessionOptions }, csrf: { name: CSRF_COOKIE, value: csrf, options: csrfOptions } }; }
function clearedSessionCookies() { return { session: { name: SESSION_COOKIE, value: "", options: { ...sessionOptions, maxAge: 0 } }, csrf: { name: CSRF_COOKIE, value: "", options: { ...csrfOptions, maxAge: 0 } } }; }

function readCookie(cookieHeader, name) {
  const value = cookieHeader?.match(new RegExp(`(?:^|; )${name}=([^;]+)`))?.[1];
  if (!value) return null;
  try { return decodeURIComponent(value); } catch { return null; }
}

// Behind a reverse proxy (the live server), request.url is the app's own listening address
// (e.g. https://0.0.0.0:3000), so the configured public address is trusted as well. Nothing else is.
function configuredPublicOrigin() {
  try { return process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL).origin : null; } catch { return null; }
}
function requestHasTrustedOrigin(request) {
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  return origin === new URL(request.url).origin || origin === configuredPublicOrigin();
}
function safeEqual(left, right) { return Buffer.byteLength(left) === Buffer.byteLength(right) && timingSafeEqual(Buffer.from(left), Buffer.from(right)); }
function requestHasValidCsrf(request) { const cookie = readCookie(request.headers.get("cookie"), CSRF_COOKIE); const header = request.headers.get("x-csrf-token"); return Boolean(cookie && header && safeEqual(cookie, header)); }
function pkceChallenge(verifier) { return createHash("sha256").update(verifier).digest("base64url"); }
function authorizationCodePayload(clientId, redirectUri, code, verifier) {
  return {
    grant_type: "authorization_code",
    client_id: clientId,
    redirect_uri: redirectUri,
    code,
    code_verifier: verifier,
  };
}

function newAuthorizationTransaction() {
  const handle = newOpaqueValue(); const state = newOpaqueValue(); const verifier = newOpaqueValue();
  return { handle, state, verifier, challenge: pkceChallenge(verifier) };
}

function readAuthorizationTransaction(cookieValue) {
  return typeof cookieValue === "string" && /^[A-Za-z0-9_-]{43,128}$/.test(cookieValue) ? cookieValue : null;
}

function statesMatch(expected, actual) { return typeof expected === "string" && typeof actual === "string" && safeEqual(expected, actual); }
function authorizationTransactionCookie(value) { return { name: AUTH_TRANSACTION_COOKIE, value, options: authorizationTransactionOptions }; }
function clearedAuthorizationTransactionCookie() { return { name: AUTH_TRANSACTION_COOKIE, value: "", options: { ...authorizationTransactionOptions, maxAge: 0 } }; }
function browserSessionPayload(authenticated) { return { authenticated }; }
function internalBffPath(path) { return `/api/internal/bff/${path}`; }

export {
  AUTH_TRANSACTION_COOKIE,
  CSRF_COOKIE,
  SESSION_COOKIE,
  authorizationCodePayload,
  authorizationTransactionCookie,
  browserSessionPayload,
  clearedAuthorizationTransactionCookie,
  clearedSessionCookies,
  internalBffPath,
  newAuthorizationTransaction,
  newOpaqueValue,
  pkceChallenge,
  readAuthorizationTransaction,
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  sessionCookies,
  statesMatch,
};
