import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(
  new URL("../src/app/(main)/dashboard/site/site-command-center.tsx", import.meta.url),
  "utf8",
);

test("hides inaccessible queue links while retaining scoped links for ready and partial cards", () => {
  const cardLoop = source.match(/\{cards\.map\(\(card\) => \{[\s\S]*?\n        \}\)\}/)?.[0] ?? "";

  assert.match(cardLoop, /const inaccessible = sectionInaccessible\(card\.key\);/);
  assert.match(
    cardLoop,
    /\{inaccessible \? \([\s\S]*?<p role="status"[^>]*>\s*\{copy\.inaccessible\}\s*<\/p>[\s\S]*?\) : null\}/,
  );
  assert.match(cardLoop, /\{!inaccessible \? \([\s\S]*?<Link href=\{card\.href\}>\{copy\.seeQueue\}<\/Link>[\s\S]*?\) : null\}/);
  assert.match(cardLoop, /ready && \(unavailable \|\| card\.key\.some\(\(key\) => data\[key\]\.status === "inaccessible"\)\)/);
  assert.match(cardLoop, /\{ready \? card\.render\(\) : null\}/);
});

test("retains the command-center locale root and contract/project context", () => {
  assert.match(
    source,
    /const context = `contractId=\$\{encodeURIComponent\(contractId\)\}&projectId=\$\{encodeURIComponent\(projectId\)\}`;/,
  );
  assert.match(source, /const anchor = \(id: string\) => `\/dashboard\/site\?\$\{context\}#\$\{id\}`;/);
  assert.match(source, /dir=\{locale === "ar" \? "rtl" : "ltr"\}\s+lang=\{locale\}/);
});
