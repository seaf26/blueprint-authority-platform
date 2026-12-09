import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const SITE = "app/(main)/dashboard/site";

test("only the site lists named in the owner decision are kept on the phone", async () => {
  const center = await source(`${SITE}/site-command-center.tsx`);
  assert.ok(
    center.includes(
      String.raw`const PHONE_LISTS = [/\/site-inspections$/, /\/site-my-inspection-requests$/, /\/site-ncrs$/];`,
    ),
  );
  assert.match(center, /if \(keepsOnPhone\(path\)\) void keepSiteList\(`queue:\$\{path\}`, queueItems\);/);
  assert.match(center, /\} catch \{\s*return phoneCopy<T>\(path\);/, "no signal falls back to the phone copy");
  assert.match(
    center,
    /serverTime: null, serverClockMonotonicMilliseconds: null, keptAt: kept\.savedAt/,
    "no server clock from an old copy",
  );
});

test("inspection and NCR lists say when they are showing the phone copy", async () => {
  const history = await source(`${SITE}/site-inspection-history.tsx`);
  assert.match(history, /readSiteList<Inspection\[\]>\(`my-inspections:\$\{contractId\}`\)/);
  assert.match(history, /listFromPhone\.replace\("\{when\}"/);
  const ncr = await source(`${SITE}/site-ncr-workflow.tsx`);
  assert.match(ncr, /readSiteList<Ncr\[\]>\(`ncrs:\$\{contractId\}`\)/);
  assert.match(ncr, /setNextCursor\(null\);/, "no paging from an offline copy");
  const copy = await source(`${SITE}/site-outbox-copy.ts`);
  assert.equal(copy.match(/listFromPhone: /g)?.length, 2, "English and Arabic");
});

test("current drawings are kept on the phone and superseded revisions removed", async () => {
  const client = await source("lib/offline/client.ts");
  assert.match(client, /export async function syncKeptDrawings\(/);
  assert.match(
    client,
    /if \(!keptIds\.has\(old\.fileVersionId\)\) await target\.setMeta\(drawingFileKey\(old\.fileVersionId\), null\);/,
  );
  assert.match(client, /\/field-documents\/\$\{encodeURIComponent\(drawing\.shopDrawingId\)\}\/content/);
  const handover = await source("app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/page.tsx");
  assert.match(handover, /<KeepFieldDrawingsButton/);
  const page = await source(`${SITE}/page.tsx`);
  assert.match(page, /<SiteDrawingsOnPhone locale=\{locale\} timeZone=\{timeZone\} \/>/);
  const copy = await source(`${SITE}/site-outbox-copy.ts`);
  assert.equal(copy.match(/drawings: \{/g)?.length, 2, "English and Arabic");
});
