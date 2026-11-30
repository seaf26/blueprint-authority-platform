import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/page.tsx", import.meta.url);
const panel = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/completion-defects-history.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

test("Payments reads exact scoped Contract Completion history and separates populated, empty, and unavailable states", async () => {
  const [pageSource, panelSource, localeSource] = await Promise.all([
    readFile(page, "utf8"),
    readFile(panel, "utf8"),
    readFile(locale, "utf8"),
  ]);

  assert.match(pageSource, /contractCompletionWorkspace\(handle, contractId\)/);
  assert.match(pageSource, /completionHistory\.status === "unauthenticated"\) redirect\("\/auth\/v2\/login"\)/);
  assert.match(panelSource, /result\.status !== "ready" \|\| result\.workspace\.project_id !== projectId \|\| result\.workspace\.contract_id !== contractId/);
  assert.match(panelSource, /workspace\.defects\.length === 0/);
  assert.match(panelSource, /workspace\.defects\.map\(\(defect\) =>/);
  assert.match(panelSource, /defect\.corrections\.map/);
  assert.match(panelSource, /defect\.closure_decisions\.map/);
  assert.match(panelSource, /workspace\.certificate\.owner_ceo_approval \? copy\.approvalRecorded : copy\.approvalPending/);
  assert.match(panelSource, /const hasConfiguredDuration = configuredDuration !== null/);
  assert.match(panelSource, /workspace\.certificate\.effective \? copy\.effective : copy\.notEffective/);
  assert.match(panelSource, /!workspace\.certificate\.owner_ceo_approval && !hasConfiguredDuration \? copy\.requiresApprovalAndDuration : !workspace\.certificate\.owner_ceo_approval \? copy\.requiresApproval : copy\.requiresDuration/);
  assert.match(panelSource, /function Unavailable/);
  assert.match(panelSource, /\{copy\.emptyBoundary\}/);
  assert.match(panelSource, /\{copy\.populatedBoundary\}/);
  assert.match(localeSource, /populatedBoundary: "This is source history only\. It does not calculate retention, change payment status, or establish release eligibility\."/);
  assert.match(panelSource, /SiteEvidencePreview/);
  assert.match(panelSource, /\/api\/contracts\/\$\{encodeURIComponent\(contractId\)\}\/completion\/evidence/);
  assert.match(panelSource, /new Intl\.DateTimeFormat\(locale === "ar" \? "ar-EG" : "en-GB"/);
  assert.match(localeSource, /completionHistory: \{[\s\S]*?An empty history does not establish payment, retention, or release eligibility/);
  assert.match(localeSource, /completionHistory: \{[\s\S]*?لا يثبت خلو السجل من العيوب أهلية السداد أو صرف الاستقطاع أو الإفراج/);
  assert.match(localeSource, /approvalRecorded: "Recorded"[\s\S]*?approvalPending: "Not recorded"[\s\S]*?requiresApprovalAndDuration: "Owner CEO approval and a configured DLP duration are both required\."[\s\S]*?requiresApproval: "Owner CEO approval is required\."[\s\S]*?requiresDuration: "A configured DLP duration is required\."/);
  assert.match(localeSource, /approvalRecorded: "مسجل"[\s\S]*?approvalPending: "غير مسجل"[\s\S]*?requiresApprovalAndDuration: "يلزم تسجيل اعتماد المدير التنفيذي للمالك وضبط مدة ضمان العيوب معًا\."[\s\S]*?requiresApproval: "يلزم تسجيل اعتماد المدير التنفيذي للمالك\."[\s\S]*?requiresDuration: "يلزم ضبط مدة ضمان العيوب\."/);
  assert.match(panelSource, /dir="ltr"/);
  assert.doesNotMatch(panelSource, /workspace\.capabilities/);
});
