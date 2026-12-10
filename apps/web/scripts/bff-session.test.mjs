import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import * as bffCore from "../src/server/auth/bff-core.js";

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFileSync(resolve(root, path), "utf8");

test("the browser session uses only secure opaque cookies", () => {
  const cookies = bffCore.sessionCookies("opaque-session", "csrf-token");

  assert.equal(cookies.session.name, "__Host-blueprint-session");
  assert.equal(cookies.session.value, "opaque-session");
  assert.deepEqual(cookies.session.options, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
  });
  assert.equal(cookies.csrf.options.httpOnly, false);
  assert.equal(cookies.csrf.options.secure, true);
  assert.equal(cookies.csrf.options.sameSite, "strict");
});

test("authorization cookie contains only an opaque transaction handle while PKCE stays server-side", () => {
  const transaction = bffCore.newAuthorizationTransaction();
  const cookie = bffCore.authorizationTransactionCookie(transaction.handle);
  const restored = bffCore.readAuthorizationTransaction(cookie.value);

  assert.equal(restored, transaction.handle);
  assert.equal(bffCore.pkceChallenge(transaction.verifier), transaction.challenge);
  assert.doesNotMatch(cookie.value, new RegExp(transaction.state));
  assert.doesNotMatch(cookie.value, new RegExp(transaction.verifier));
  assert.equal(bffCore.readAuthorizationTransaction("not-a-valid-opaque-handle"), null);
});

test("public authorization-code exchange payload uses PKCE without a client secret", () => {
  const payload = bffCore.authorizationCodePayload(
    "public-client-id",
    "https://app.example.test/api/auth/callback",
    "authorization-code",
    "pkce-verifier",
  );

  assert.deepEqual(payload, {
    grant_type: "authorization_code",
    client_id: "public-client-id",
    redirect_uri: "https://app.example.test/api/auth/callback",
    code: "authorization-code",
    code_verifier: "pkce-verifier",
  });
  assert.equal(Object.hasOwn(payload, "client_secret"), false);
});

test("browser-facing auth payloads never contain Passport credentials", () => {
  assert.deepEqual(bffCore.browserSessionPayload(true), { authenticated: true });
  assert.deepEqual(bffCore.browserSessionPayload(false), { authenticated: false });
  assert.doesNotMatch(JSON.stringify(bffCore.browserSessionPayload(true)), /access_token|refresh_token/);
});

test("cookie-authenticated mutations require same-origin double-submit CSRF", () => {
  const url = "https://app.example.test/api/auth/refresh";
  const accepted = new Request(url, {
    headers: {
      origin: "https://app.example.test",
      cookie: "blueprint-csrf=synthetic-csrf",
      "x-csrf-token": "synthetic-csrf",
    },
  });
  const foreign = new Request(url, {
    headers: {
      origin: "https://evil.example.test",
      cookie: "blueprint-csrf=synthetic-csrf",
      "x-csrf-token": "synthetic-csrf",
    },
  });
  const replayed = new Request(url, {
    headers: {
      origin: "https://app.example.test",
      cookie: "blueprint-csrf=synthetic-csrf",
      "x-csrf-token": "different-csrf",
    },
  });

  assert.equal(bffCore.requestHasTrustedOrigin(accepted), true);
  assert.equal(bffCore.requestHasValidCsrf(accepted), true);
  assert.equal(bffCore.requestHasTrustedOrigin(foreign), false);
  assert.equal(bffCore.requestHasValidCsrf(replayed), false);
});

test("behind a reverse proxy the configured public address is trusted, and nothing else", () => {
  // The live server's Next.js sees its own listening address, not the public one.
  const url = "https://0.0.0.0:3000/api/auth/login";
  const previous = process.env.NEXT_PUBLIC_SITE_URL;
  process.env.NEXT_PUBLIC_SITE_URL = "https://app.example.test";
  try {
    const fromSite = new Request(url, { method: "POST", headers: { origin: "https://app.example.test" } });
    const fromElsewhere = new Request(url, { method: "POST", headers: { origin: "https://evil.example.test" } });
    const noOrigin = new Request(url, { method: "POST" });
    assert.equal(bffCore.requestHasTrustedOrigin(fromSite), true);
    assert.equal(bffCore.requestHasTrustedOrigin(fromElsewhere), false);
    assert.equal(bffCore.requestHasTrustedOrigin(noOrigin), false);
    process.env.NEXT_PUBLIC_SITE_URL = "not a url";
    assert.equal(bffCore.requestHasTrustedOrigin(fromSite), false);
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = previous;
  }
});

test("the BFF uses the actual secret-gated internal API route", () => {
  assert.equal(bffCore.internalBffPath("sessions/session-handle"), "/api/internal/bff/sessions/session-handle");
});

test("authorize, callback, and refresh route handlers exist outside browser credential storage", () => {
  for (const path of [
    "src/app/api/auth/authorize/route.ts",
    "src/app/api/auth/callback/route.ts",
    "src/app/api/auth/refresh/route.ts",
  ]) {
    assert.equal(existsSync(resolve(root, path)), true, path);
  }

  for (const path of [
    "src/app/api/auth/login/route.ts",
    "src/app/api/auth/callback/route.ts",
    "src/app/api/auth/refresh/route.ts",
    "src/app/api/auth/session/route.ts",
  ]) {
    assert.doesNotMatch(read(path), /access_token\s*:/);
    assert.doesNotMatch(read(path), /refresh_token\s*:/);
  }
});
