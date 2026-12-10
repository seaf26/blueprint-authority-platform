import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(
  new URL("../src/app/(main)/dashboard/site/site-command-center.tsx", import.meta.url),
  "utf8",
);

// Owner request 10 Dec 2026: no boxes a person can never open; the page's note says access is limited.
test("leaves out inaccessible queues while retaining scoped links for ready and partial cards", () => {
  const cardLoop = source.match(/\{cards\.filter\([\s\S]*?\n        \}\)\}/)?.[0] ?? "";

  assert.match(cardLoop, /cards\.filter\(\(card\) => !sectionInaccessible\(card\.key\)\)\.map/);
  assert.match(cardLoop, /<Link href=\{card\.href\}>\{copy\.seeQueue\}<\/Link>/);
  assert.match(cardLoop, /ready && \(unavailable \|\| card\.key\.some\(\(key\) => data\[key\]\.status === "inaccessible"\)\)/);
  assert.match(cardLoop, /\{ready \? card\.render\(\) : null\}/);
  assert.match(source, /anyInaccessible && anyAccessible \? <p[^>]*>\{copy\.accessLimited\}<\/p>/);
});

test("retains the command-center locale root and contract/project context", () => {
  assert.match(
    source,
    /const context = `contractId=\$\{encodeURIComponent\(contractId\)\}&projectId=\$\{encodeURIComponent\(projectId\)\}`;/,
  );
  assert.match(source, /const anchor = \(id: string\) => `\/dashboard\/site\?\$\{context\}&section=\$\{section\(id\)\}#\$\{id\}`;/);
  assert.match(source, /dir=\{locale === "ar" \? "rtl" : "ltr"\}\s+lang=\{locale\}/);
});
