import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const page = readFileSync(new URL("../src/app/(main)/dashboard/default/page.tsx", import.meta.url), "utf8");
const messages = readFileSync(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8");

test("project list metadata follows the account EN/AR locale", () => {
  assert.match(page, /export async function generateMetadata\(\): Promise<Metadata>/);
  assert.match(page, /resolveDashboardLocale\(\(await cookies\(\)\)\.get\("ba_locale"\)\?\.value\)/);
  assert.match(page, /dashboardMessages\[locale\]\.workspace\.projectList/);
  assert.match(page, /title: copy\.metadataTitle/);
  assert.match(page, /description: copy\.metadataDescription/);
  assert.match(page, /canonical: "\/dashboard\/projects"/);
  assert.match(messages, /metadataTitle: "Projects \| Blueprint Authority"/);
  assert.match(messages, /metadataDescription: "Projects currently available to your account\."/);
  assert.match(messages, /metadataTitle: "المشروعات \| Blueprint Authority"/);
  assert.match(messages, /metadataDescription: "المشروعات المتاحة لحسابك حاليًا\."/);
  assert.match(messages, /projectIdentifier: "Project ID"/);
  assert.match(messages, /projectIdentifier: "معرّف المشروع"/);
});
