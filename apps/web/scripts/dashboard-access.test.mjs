import { hasActiveDashboardSession } from "../src/server/auth/dashboard-access.mjs";
import assert from "node:assert/strict";
import test from "node:test";

test("dashboard access rejects a missing session without calling Identity", async () => {
  let checked = false;
  const allowed = await hasActiveDashboardSession(null, async () => {
    checked = true;
    return true;
  });

  assert.equal(allowed, false);
  assert.equal(checked, false);
});

test("dashboard access requires the current BFF session to remain active", async () => {
  assert.equal(await hasActiveDashboardSession("opaque-handle", async () => true), true);
  assert.equal(await hasActiveDashboardSession("opaque-handle", async () => false), false);
});

test("dashboard access fails closed when the session authority is unavailable", async () => {
  const allowed = await hasActiveDashboardSession("opaque-handle", async () => {
    throw new Error("internal host detail");
  });

  assert.equal(allowed, false);
});
