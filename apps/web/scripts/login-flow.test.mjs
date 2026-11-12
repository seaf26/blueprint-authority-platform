import { submitLoginCredentials, submitPreviewRoleLogin } from "../src/lib/auth/login-flow.mjs";
import assert from "node:assert/strict";
import test from "node:test";

test("login sends credentials only to the same-origin BFF and returns no token data", async () => {
  let captured;
  const result = await submitLoginCredentials(
    async (url, options) => {
      captured = { url, options };
      return new Response(JSON.stringify({ authenticated: true }), { status: 200 });
    },
    "owner@example.test",
    "synthetic-password",
  );

  assert.equal(captured.url, "/api/auth/login");
  assert.equal(captured.options.method, "POST");
  assert.equal(captured.options.credentials, "same-origin");
  assert.equal(captured.options.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(captured.options.body), {
    email: "owner@example.test",
    password: "synthetic-password",
  });
  assert.deepEqual(result, { ok: true });
  assert.equal("access_token" in result, false);
  assert.equal("refresh_token" in result, false);
});

test("login maps credential rejection to a generic user-facing failure", async () => {
  const result = await submitLoginCredentials(
    async () => new Response(JSON.stringify({ error: "invalid_credentials" }), { status: 401 }),
    "owner@example.test",
    "wrong-password",
  );

  assert.deepEqual(result, { ok: false, reason: "credentials" });
});

test("login reports BFF and network failures without exposing response bodies", async () => {
  const unavailable = await submitLoginCredentials(
    async () => new Response(JSON.stringify({ error: "session_unavailable" }), { status: 503 }),
    "owner@example.test",
    "synthetic-password",
  );
  const networkFailure = await submitLoginCredentials(
    async () => {
      throw new Error("internal host detail");
    },
    "owner@example.test",
    "synthetic-password",
  );

  assert.deepEqual(unavailable, { ok: false, reason: "unavailable" });
  assert.deepEqual(networkFailure, { ok: false, reason: "unavailable" });
});

test("preview role login sends only the role to the same-origin BFF", async () => {
  let captured;
  const result = await submitPreviewRoleLogin(async (url, options) => {
    captured = { url, options };
    return new Response(JSON.stringify({ authenticated: true }), { status: 200 });
  }, "design-owner-ceo");

  assert.equal(captured.url, "/api/auth/preview-login");
  assert.equal(captured.options.method, "POST");
  assert.equal(captured.options.credentials, "same-origin");
  assert.deepEqual(JSON.parse(captured.options.body), { role: "design-owner-ceo" });
  assert.deepEqual(result, { ok: true });
  assert.equal("email" in JSON.parse(captured.options.body), false);
  assert.equal("password" in JSON.parse(captured.options.body), false);
});
