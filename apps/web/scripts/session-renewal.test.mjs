import { requestWithCurrentSession } from "../src/server/auth/dashboard-data.mjs";
import { rememberSession, shareRenewal } from "../src/server/auth/session-renewal.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const soon = () => new Date(Date.now() + 600_000).toISOString();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A server whose refresh tokens work once, and a page that remembers its session as bff.ts does. */
function setUp({ expired = true } = {}) {
  let stored = {
    access_token: "a1",
    refresh_token: "r1",
    access_token_expires_at: expired ? new Date(0).toISOString() : soon(),
  };
  let made = 1;
  const used = new Set();
  const counts = { reads: 0, renewals: 0, refused: 0 };
  const share = shareRenewal(new Map());
  const page = () => {
    const sessions = new Map();
    return {
      getSessionCredentials: (handle) =>
        rememberSession(sessions, handle, async () => {
          counts.reads += 1;
          return { ...stored };
        }),
      refreshTokens: async (token) => {
        const tokens = await share(token, async () => {
          await wait(5);
          if (used.has(token)) {
            counts.refused += 1;
            return null;
          }
          used.add(token);
          counts.renewals += 1;
          made += 1;
          return { access_token: `a${made}`, refresh_token: `r${made}`, expires_in: 900 };
        });
        if (!tokens) sessions.clear();
        return tokens;
      },
      rotateSession: async (_handle, expected, tokens) => {
        await wait(5);
        const first = stored.refresh_token === expected;
        if (first)
          stored = {
            access_token: tokens.access_token,
            refresh_token: tokens.refresh_token,
            access_token_expires_at: soon(),
          };
        sessions.clear();
        return first;
      },
    };
  };
  const call = (deps) =>
    requestWithCurrentSession(
      "handle",
      deps,
      async (token) => new Response("{}", { status: token === stored.access_token ? 200 : 401 }),
    );
  return { page, call, counts };
}

test("reads made one after another stay signed in when the access token expires", async () => {
  const { page, call, counts } = setUp();
  const deps = page();
  for (let i = 0; i < 3; i += 1) assert.equal((await call(deps)).status, "response");
  assert.equal(counts.renewals, 1);
  assert.equal(counts.refused, 0);
});

test("reads made together, in several open pages, renew once and all stay signed in", async () => {
  const { page, call, counts } = setUp();
  const pages = [page(), page(), page()];
  const results = await Promise.all(pages.flatMap((deps) => [call(deps), call(deps), call(deps), call(deps)]));
  assert.ok(results.every((result) => result.status === "response"));
  assert.equal(counts.renewals, 1);
  assert.equal(counts.refused, 0);
});

test("a page with a fresh session looks it up once", async () => {
  const { page, call, counts } = setUp({ expired: false });
  const deps = page();
  await Promise.all([call(deps), call(deps), call(deps)]);
  await call(deps);
  assert.equal(counts.reads, 1);
});

test("a refused or failed renewal is not kept", async () => {
  const share = shareRenewal(new Map());
  assert.equal(await share("r", async () => null), null);
  await assert.rejects(
    share("r", async () => {
      throw new Error("offline");
    }),
  );
  assert.equal(await share("r", async () => "tokens"), "tokens");
});

test("every session read goes past the framework's own memory of equal requests", async () => {
  const source = await readFile(new URL("../src/server/auth/bff.ts", import.meta.url), "utf8");
  const read = source.slice(
    source.indexOf("export async function getSessionCredentials"),
    source.indexOf("function accessTokenId"),
  );
  assert.match(read, /rememberSession\(/);
  assert.match(read, /signal: new AbortController\(\)\.signal/);
});
