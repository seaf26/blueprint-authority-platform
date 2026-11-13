import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/completion/page.tsx", import.meta.url);
const copy = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/completion/completion-copy.ts", import.meta.url);

test("completion defect events display locale-formatted timestamps with bidi isolation", async () => {
  const [pageSource, copySource] = await Promise.all([readFile(page, "utf8"), readFile(copy, "utf8")]);

  assert.match(pageSource, /new Intl\.DateTimeFormat\(locale === "ar" \? "ar-EG" : "en-GB", \{[\s\S]*?dateStyle: "medium",[\s\S]*?timeStyle: "short",[\s\S]*?timeZone: "UTC"/);
  assert.match(pageSource, /copy\.reportedAt}: <time dateTime=\{defect\.reported_at\} dir="auto">\{formatDateTime\(defect\.reported_at\)\}<\/time>/);
  assert.match(pageSource, /copy\.correctedAt}: <time dateTime=\{entry\.recorded_at\} dir="auto">\{formatDateTime\(entry\.recorded_at\)\}<\/time>/);
  assert.match(pageSource, /copy\.decidedAt}: <time dateTime=\{entry\.decided_at\} dir="auto">\{formatDateTime\(entry\.decided_at\)\}<\/time>/);
  assert.match(copySource, /reportedAt: "Reported at"/);
  assert.match(copySource, /correctedAt: "Corrected at"/);
  assert.match(copySource, /decidedAt: "Decided at"/);
  assert.match(copySource, /reportedAt: "تاريخ ووقت التسجيل"/);
  assert.match(copySource, /correctedAt: "تاريخ ووقت التصحيح"/);
  assert.match(copySource, /decidedAt: "تاريخ ووقت القرار"/);
});
