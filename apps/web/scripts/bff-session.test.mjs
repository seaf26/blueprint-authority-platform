import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import bffCore from "../src/server/auth/bff-core.js";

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

test("authorization state is signed, tied to its verifier, and uses S256", () => {
  const transaction = bffCore.newAuthorizationTransaction("synthetic-bff-secret");
  const restored = bffCore.readAuthorizationTransaction(transaction.cookieValue, "synthetic-bff-secret");

  assert.deepEqual(restored, { state: transaction.state, verifier: transaction.verifier });
  assert.equal(bffCore.pkceChallenge(restored.verifier), transaction.challenge);
  assert.equal(bffCore.readAuthorizationTransaction(transaction.cookieValue, "wrong-secret"), null);
  assert.equal(bffCore.statesMatch(restored.state, "wrong-state"), false);
});

test("authorization transactions expire after their signed ten-minute window", () => {
  const now = 1_800_000_000_000;
  const transaction = bffCore.newAuthorizationTransaction("synthetic-bff-secret", now);

  assert.notEqual(bffCore.readAuthorizationTransaction(transaction.cookieValue, "synthetic-bff-secret", now + 599_999), null);
  assert.equal(bffCore.readAuthorizationTransaction(transaction.cookieValue, "synthetic-bff-secret", now + 600_000), null);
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
