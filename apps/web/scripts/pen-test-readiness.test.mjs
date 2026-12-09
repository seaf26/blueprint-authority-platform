import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { clientAddress, clientAddressHeaders } from "../src/server/auth/client-address.ts";

test("the visitor address is the first real IP the front server reports, and nothing else", () => {
  const ask = (headers) => clientAddress(new Request("http://x.test/", { headers }));
  assert.equal(ask({ "x-forwarded-for": "203.0.113.7, 10.0.0.2" }), "203.0.113.7");
  assert.equal(ask({ "x-forwarded-for": "not-an-ip" }), null);
  assert.equal(ask({ "x-forwarded-for": "2001:db8::1" }), "2001:db8::1");
  assert.equal(ask({ "x-real-ip": "198.51.100.4" }), "198.51.100.4");
  assert.equal(ask({}), null);
});

test("the address travels to the API only together with the shared secret", () => {
  const before = process.env.IDENTITY_ACCESS_BFF_SHARED_SECRET;
  process.env.IDENTITY_ACCESS_BFF_SHARED_SECRET = "secret-for-test";
  assert.deepEqual(clientAddressHeaders("203.0.113.7"), { "X-Identity-Bff-Secret": "secret-for-test", "X-Client-Address": "203.0.113.7" });
  assert.deepEqual(clientAddressHeaders(null), {});
  delete process.env.IDENTITY_ACCESS_BFF_SHARED_SECRET;
  assert.deepEqual(clientAddressHeaders("203.0.113.7"), {});
  if (before !== undefined) process.env.IDENTITY_ACCESS_BFF_SHARED_SECRET = before;
});

test("every page is sent with the baseline browser protections", async () => {
  const config = (await import("../next.config.mjs")).default;
  const [{ headers }] = await config.headers();
  const names = headers.map((header) => header.key);
  for (const required of ["X-Content-Type-Options", "X-Frame-Options", "Content-Security-Policy", "Referrer-Policy", "Permissions-Policy"]) {
    assert.ok(names.includes(required), `${required} is sent`);
  }
  assert.match(headers.find((header) => header.key === "Content-Security-Policy").value, /frame-ancestors 'none'/);
});

test("the production settings example keeps the platform two-step rule on", async () => {
  const example = await readFile(new URL("../../../deploy/.env.production.example", import.meta.url), "utf8");
  assert.match(example, /^TWO_STEP_PLATFORM_REQUIRED=true$/m);
});
