import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("permitted-project Site quality summaries stay date-selected, authorized, and page-scoped", async () => {
  const [page, summaries, bff, locale, reportPage, reportWorkspace] = await Promise.all([
    read("../src/app/(main)/dashboard/default/page.tsx"),
    read("../src/app/(main)/dashboard/projects/permitted-project-site-quality-summaries.tsx"),
    read("../src/server/auth/bff.ts"),
    read("../src/lib/i18n/dashboard-locale.ts"),
    read("../src/app/(main)/dashboard/projects/[projectId]/site-quality/page.tsx"),
    read("../src/app/(main)/dashboard/projects/[projectId]/site-quality/project-site-quality-workspace.tsx"),
  ]);

  assert.match(page, /projects=\{result\.projects\.map\(\(\{ id, label \}\) => \(\{ id, label \}\)\)\}/);
  assert.match(page, /key=\{JSON\.stringify\(result\.projects\.map\(\(\{ id, label \}\) => \[id, label\]\)\)\}/);
  assert.match(page, /copy\.createProject/);
  assert.match(page, /result\.nextCursor/);
  assert.match(page, /scopeQuery/);

  assert.match(summaries, /type="date" value=\{from\} required/);
  assert.match(summaries, /type="date" value=\{to\} required/);
  assert.match(summaries, /validInclusiveRange\(from, to\)/);
  assert.match(summaries, /for \(const project of projects\)/);
  assert.match(summaries, /const response = await fetch/);
  assert.match(summaries, /projects\.length === 0 \|\| loadingRef\.current/);
  assert.match(summaries, /loadingRef\.current = true/);
  assert.match(summaries, /loadingRef\.current = false/);
  assert.doesNotMatch(summaries, /Promise\.all\(projects\.map/);
  assert.match(summaries, /cache: "no-store", credentials: "same-origin"/);
  assert.match(summaries, /if \(result\.status !== "ready" \|\| !isReadySummary/);
  assert.match(summaries, /result\.status === "denied" \|\| result\.status === "inaccessible"/);
  assert.match(summaries, /state === "partial"/);
  assert.match(summaries, /state === "denied"/);
  assert.match(summaries, /state === "unavailable"/);
  assert.match(summaries, /formatProjectDateTime\(report\.dataAsOf, locale, report\.period\.timeZone\)/);
  assert.match(summaries, /site-quality\?from=\$\{encodeURIComponent\(period\.from\)\}&to=\$\{encodeURIComponent\(period\.to\)\}/);
  assert.match(summaries, /period: \{ from, to \}/);
  assert.match(summaries, /site-quality\?from=\$\{encodeURIComponent\(period\.from\)\}&to=\$\{encodeURIComponent\(period\.to\)\}/);
  assert.match(summaries, /site-quality-open-records/);
  assert.match(summaries, /site-quality-graded-records/);
  assert.match(summaries, /site-quality-grade-d-records/);
  assert.match(summaries, /site-quality-open-ncr-records/);
  assert.match(summaries, /new Intl\.NumberFormat\(locale === "ar" \? "ar-EG"/);
  assert.match(summaries, /dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(summaries, /onClick=\{reset\} type="button"/);
  assert.match(summaries, /<form[\s\S]*onSubmit=\{\(event\) => void load\(event\)\}/);
  assert.doesNotMatch(summaries, /useEffect\(/);

  assert.match(bff, /Object\.keys\(meta\)\.sort\(\)\.join\(','\) !== 'correlation_id,data_as_of'/);
  assert.match(bff, /isProjectSiteQualityDataAsOf\(meta\.data_as_of\)/);
  assert.match(bff, /dataAsOf: meta\.data_as_of/);
  assert.match(locale, /siteQualitySummaries: \{[\s\S]*?dataAsOf: "Report data as of \{date\}"/);
  assert.match(locale, /siteQualitySummaries: \{[\s\S]*?dataAsOf: "بيانات التقرير حتى \{date\}"/);
  assert.match(locale, /ملخصات جودة الموقع للمشروعات/);

  assert.match(reportPage, /searchParams: Promise/);
  assert.match(reportPage, /selectedReportPeriod\(query\.from, query\.to\)/);
  assert.match(reportPage, /reportPeriod=\{reportPeriod\}/);
  assert.match(reportPage, /key=\{`\$\{reportPeriod\?\.from \?\? "default"\}:\$\{reportPeriod\?\.to \?\? "default"\}`\}/);
  assert.match(reportPage, /\(toDate - fromDate\) \/ 86_400_000 \+ 1 <= 367/);
  assert.match(reportWorkspace, /reportPeriod \?\? fallbackPeriod/);
  assert.match(reportWorkspace, /load\(initialPeriod\.from, initialPeriod\.to\)/);
  assert.match(reportWorkspace, /site-quality-open-ncr-records/);
  assert.match(reportWorkspace, /target\.closest\("details"\)\?\.setAttribute\("open", ""\)/);
});
