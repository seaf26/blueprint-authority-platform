const { createHash, createHmac, randomBytes, timingSafeEqual } = require("node:crypto");

const SESSION_COOKIE = "__Host-blueprint-session";
const CSRF_COOKIE = "blueprint-csrf";
const AUTH_TRANSACTION_COOKIE = "__Host-blueprint-auth-transaction";
const sessionOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/" };
const csrfOptions = { httpOnly: false, secure: true, sameSite: "strict", path: "/" };
const authorizationTransactionOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 };

function newOpaqueValue() { return randomBytes(32).toString("base64url"); }
function sessionCookies(session, csrf) { return { session: { name: SESSION_COOKIE, value: session, options: sessionOptions }, csrf: { name: CSRF_COOKIE, value: csrf, options: csrfOptions } }; }
function clearedSessionCookies() { return { session: { name: SESSION_COOKIE, value: "", options: { ...sessionOptions, maxAge: 0 } }, csrf: { name: CSRF_COOKIE, value: "", options: { ...csrfOptions, maxAge: 0 } } }; }

function readCookie(cookieHeader, name) {
  const value = cookieHeader?.match(new RegExp(`(?:^|; )${name}=([^;]+)`))?.[1];
  if (!value) return null;
  try { return decodeURIComponent(value); } catch { return null; }
}

function requestHasTrustedOrigin(request) { const origin = request.headers.get("origin"); return origin !== null && origin === new URL(request.url).origin; }
function safeEqual(left, right) { return Buffer.byteLength(left) === Buffer.byteLength(right) && timingSafeEqual(Buffer.from(left), Buffer.from(right)); }
function requestHasValidCsrf(request) { const cookie = readCookie(request.headers.get("cookie"), CSRF_COOKIE); const header = request.headers.get("x-csrf-token"); return Boolean(cookie && header && safeEqual(cookie, header)); }
function pkceChallenge(verifier) { return createHash("sha256").update(verifier).digest("base64url"); }
function sign(value, secret) { return createHmac("sha256", secret).update(value).digest("base64url"); }

function newAuthorizationTransaction(secret, now = Date.now()) {
  const state = newOpaqueValue(); const verifier = newOpaqueValue();
  const payload = Buffer.from(JSON.stringify({ state, verifier, expiresAt: now + 600_000 })).toString("base64url");
  return { state, verifier, challenge: pkceChallenge(verifier), cookieValue: `${payload}.${sign(payload, secret)}` };
}

function readAuthorizationTransaction(cookieValue, secret, now = Date.now()) {
  if (!cookieValue) return null;
  const [payload, signature, ...extra] = cookieValue.split(".");
  if (!payload || !signature || extra.length > 0 || !safeEqual(signature, sign(payload, secret))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof parsed.state !== "string" || typeof parsed.verifier !== "string" || parsed.state.length < 43 || parsed.verifier.length < 43 || !Number.isSafeInteger(parsed.expiresAt) || parsed.expiresAt <= now) return null;
    return { state: parsed.state, verifier: parsed.verifier };
  } catch { return null; }
}

function statesMatch(expected, actual) { return typeof expected === "string" && typeof actual === "string" && safeEqual(expected, actual); }
function authorizationTransactionCookie(value) { return { name: AUTH_TRANSACTION_COOKIE, value, options: authorizationTransactionOptions }; }
function clearedAuthorizationTransactionCookie() { return { name: AUTH_TRANSACTION_COOKIE, value: "", options: { ...authorizationTransactionOptions, maxAge: 0 } }; }
function browserSessionPayload(authenticated) { return { authenticated }; }
function internalBffPath(path) { return `/api/internal/bff/${path}`; }

module.exports = { AUTH_TRANSACTION_COOKIE, CSRF_COOKIE, SESSION_COOKIE, authorizationTransactionCookie, browserSessionPayload, clearedAuthorizationTransactionCookie, clearedSessionCookies, internalBffPath, newAuthorizationTransaction, newOpaqueValue, pkceChallenge, readAuthorizationTransaction, readCookie, requestHasTrustedOrigin, requestHasValidCsrf, sessionCookies, statesMatch };
