import { apiDateTime } from "../src/app/(main)/dashboard/site/api-date-time.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("Site times are sent in the one shape the API accepts", () => {
  assert.equal(apiDateTime("2026-12-06T22:03:00.000Z"), "2026-12-06T22:03:00+00:00");
  assert.equal(apiDateTime("2026-12-06T22:03:07.571Z"), "2026-12-06T22:03:07+00:00");
  assert.equal(apiDateTime("2026-12-07T00:03:00+02:00"), "2026-12-06T22:03:00+00:00");
  assert.equal(apiDateTime(Date.UTC(2026, 11, 6, 22, 3, 7, 999)), "2026-12-06T22:03:07+00:00");
  assert.equal(apiDateTime(null), null);
  assert.equal(apiDateTime("not a time"), null);
});

test("every NCR form sends its times through the API shape", async () => {
  const workflow = await readFile(
    new URL("../src/app/(main)/dashboard/site/site-ncr-workflow.tsx", import.meta.url),
    "utf8",
  );
  assert.match(workflow, /const isoNow = \(\) => apiDateTime\(Date\.now\(\)\)/);
  assert.equal(workflow.match(/apiDateTime\(projectDateTimeInputToIso\(/g)?.length, 2);
  const gradeD = await readFile(
    new URL(
      "../src/app/(main)/dashboard/site/inspections/[inspectionId]/site-grade-d-ncr-response-form.tsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(gradeD, /const completedAtIso = apiDateTime\(projectDateTimeInputToIso\(completedAt, timeZone\)\);/);
});
