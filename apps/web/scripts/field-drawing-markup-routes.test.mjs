import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const DIR = "app/api/contracts/[contractId]/field-documents/[shopDrawingId]/markups";

test("markup routes check same-origin and CSRF on every change, and only UUIDs reach the API", async () => {
  const helpers = await read(`${DIR}/route-helpers.ts`);
  assert.match(
    helpers,
    /if \(mutating && \(!requestHasTrustedOrigin\(request\) \|\| !requestHasValidCsrf\(request\)\)\)/,
  );
  assert.match(helpers, /text\.length > MAX_MARKUP_BODY/);
  const list = await read(`${DIR}/route.ts`);
  assert.match(list, /export async function GET[\s\S]*sessionHandle\(request, false\)/);
  assert.match(list, /export async function POST[\s\S]*sessionHandle\(request, true\)/);
  const one = await read(`${DIR}/[markupId]/route.ts`);
  assert.match(one, /sessionHandle\(request, true\)/);
  assert.match(one, /validIds\(contractId, shopDrawingId, markupId\)/);
  const command = await read(`${DIR}/[markupId]/commands/[command]/route.ts`);
  assert.match(command, /const COMMANDS = \["share", "discard"\];/);
  assert.match(command, /!COMMANDS\.includes\(command\)\) return notFound\(\);/);
});

test("the server client sends only the session token and keeps the API's answer codes", async () => {
  const client = await read("server/auth/field-drawing-markups.ts");
  assert.match(client, /^import "server-only";/);
  assert.match(client, /redirect: "error"/);
  for (const [status, name] of [
    [401, "unauthenticated"],
    [404, "inaccessible"],
    [409, "conflict"],
    [422, "invalid"],
  ]) {
    assert.ok(client.includes(`response.status === ${status}) return { status: "${name}" }`), name);
  }
});
