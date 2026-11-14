import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Design dependency create routes keep session authority and strict same-origin CSRF handling", () => {
  const postRoute = source("../src/app/api/design/projects/[projectId]/dependencies/route.ts");
  const responsibleRoute = source("../src/app/api/design/projects/[projectId]/dependencies/eligible-responsibles/route.ts");

  assert.match(postRoute, /requestHasTrustedOrigin\(request\)/);
  assert.match(postRoute, /requestHasValidCsrf\(request\)/);
  assert.match(postRoute, /readCookie\(request\.headers\.get\("cookie"\), SESSION_COOKIE\)/);
  assert.match(postRoute, /Object\.keys\(input\)\.some\(\(key\) => !\["command_id", "upstream_discipline", "blocked_discipline", "reason", "responsible_customer_account_id"\]/);
  assert.match(postRoute, /recordProjectDesignDependency\(handle/);
  assert.match(postRoute, /ineligible: 422/);
  assert.match(responsibleRoute, /\[\.\.\.query\.keys\(\)\]\.some/);
  assert.match(responsibleRoute, /projectDesignDependencyResponsibles\(handle/);
  assert.match(responsibleRoute, /Cache-Control/);
});

test("Project Director dependency entry uses only current discipline-pair and responsible-account choices", () => {
  const form = source("../src/app/(main)/dashboard/projects/[projectId]/design/dependency-record-form.tsx");
  const page = source("../src/app/(main)/dashboard/projects/[projectId]/design/page.tsx");
  const locale = source("../src/lib/i18n/dashboard-locale.ts");

  assert.match(page, /result\.recordablePairs\.length > 0/);
  assert.match(page, /const numberLocale = locale === "ar" \? "ar-EG" : "en-GB"/);
  assert.match(page, /Intl\.RelativeTimeFormat\(numberLocale, \{ numeric: "auto" \}\)/);
  assert.match(page, /dependency\.status === "open" \? formatOpenAge\(dependency\.recordedAt\) : null/);
  assert.match(page, /Number\.isFinite\(recordedAt\) \|\| elapsedSeconds < 0\) return null/);
  assert.match(form, /eligible-responsibles\?/);
  assert.match(form, /responsible_customer_account_id: responsibleId/);
  assert.match(form, /noResponsibles/);
  assert.match(form, /X-CSRF-Token/);
  assert.match(form, /crypto\.randomUUID\(\)/);
  assert.match(form, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(locale, /createTitle: "Record a coordination dependency"/);
  assert.match(locale, /createTitle: "تسجيل اعتماد للتنسيق"/);
});
