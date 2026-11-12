import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const pageFile = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/comments/page.tsx", import.meta.url);

test("Design comments metadata retains the project EN/AR title and description binding", async () => {
  const [locale, page] = await Promise.all([readFile(localeFile, "utf8"), readFile(pageFile, "utf8")]);
  assert.match(locale, /metadataTitle: "Design comment inbox \| Blueprint Authority"/);
  assert.match(locale, /metadataTitle: "صندوق ملاحظات التصميم \| Blueprint Authority"/);
  assert.match(locale, /accessDescription:/);
  assert.match(page, /projectDashboardLocale/);
  assert.match(page, /const copy = dashboardMessages\[locale\]\.workspace\.design\.commentWorkspace/);
  assert.match(page, /description: copy\.accessDescription/);
});
