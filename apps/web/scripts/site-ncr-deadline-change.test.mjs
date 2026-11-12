import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../src/", import.meta.url);

test("manual NCR deadline change is permission-gated, append-only, bilingual, and has no penalty effect", async () => {
  const [page, apiRoute, client, locale, apiService] = await Promise.all([
    readFile(new URL("app/(main)/dashboard/site/site-ncr-workflow.tsx", root), "utf8"),
    readFile(new URL("app/api/contracts/[contractId]/site-ncrs/[ncrId]/deadline/route.ts", root), "utf8"),
    readFile(new URL("server/auth/bff.ts", root), "utf8"),
    readFile(new URL("lib/i18n/dashboard-locale.ts", root), "utf8"),
    readFile(new URL("../../api/app/Modules/Site/Services/ChangeManualSiteNcrDeadline.php", import.meta.url), "utf8"),
  ]);

  assert.match(page, /item\.canChangeDeadline/);
  assert.match(page, /deadlineRevisions/);
  assert.match(page, /deadlineReasonRequired/);
  assert.match(apiRoute, /requestHasTrustedOrigin/);
  assert.match(apiRoute, /requestHasValidCsrf/);
  assert.match(apiRoute, /businessVersion/);
  assert.match(client, /site\/ncrs\/\$\{encodeURIComponent\(value\.ncrId\)\}\/commands:change-deadline/);
  assert.match(locale, /deadlineHistory: "Authorised deadline history"/);
  assert.match(locale, /deadlineHistory: "سجل المواعيد المعتمدة"/);
  assert.match(apiService, /site\.ncr\.deadline\.change/);
  assert.match(apiService, /unavailable-until-active-contract-rule/);
  assert.match(apiService, /createDeadlineRevision/);
  assert.doesNotMatch(apiService, /amount|currency|deduct|payment/i);
});
