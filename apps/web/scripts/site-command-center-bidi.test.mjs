import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(
  new URL("../src/app/(main)/dashboard/site/site-command-center.tsx", import.meta.url),
  "utf8",
);

test("isolates command-center card values without changing their scoped links or locale root", () => {
  const itemLink = source.match(/function ItemLink[\s\S]*?\n}\n$/m)?.[0] ?? "";

  assert.match(itemLink, /<bdi dir="auto">\{title\}<\/bdi>/);
  assert.match(itemLink, /<bdi dir="auto">\{detail\}<\/bdi>/);
  assert.match(itemLink, /<Link href=\{href\}/);
  assert.match(
    source,
    /const context = `contractId=\$\{encodeURIComponent\(contractId\)\}&projectId=\$\{encodeURIComponent\(projectId\)\}`;/,
  );
  assert.match(source, /dir=\{locale === "ar" \? "rtl" : "ltr"\}\s+lang=\{locale\}/);
});
