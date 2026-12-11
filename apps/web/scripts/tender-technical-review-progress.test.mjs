import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parseTenderTechnicalScore } from "../src/lib/tenders/technical-score.mjs";

const workspace = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/technical-review-workspace.tsx",
  import.meta.url,
);
const loading = new URL("../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/loading.tsx", import.meta.url);
const locale = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const dashboardData = new URL("../src/server/auth/dashboard-data.mjs", import.meta.url);

test("technical review shows one criterion at a time with accessible progress navigation", async () => {
  const source = await readFile(workspace, "utf8");
  assert.match(source, /const \[bidSearch, setBidSearch\] = useState\(""\)/);
  assert.match(source, /const \[bidListFilter, setBidListFilter\] = useState<"all" \| "pending" \| "reviewed">\("all"\)/);
  assert.match(source, /const visibleBids = workspace\.bids\.filter/);
  assert.match(source, /const matchesSearch = normalizedBidSearch === "" \|\| bidLabel\.includes\(normalizedBidSearch\)/);
  assert.match(source, /bidListFilter === "reviewed" \? reviewed : !reviewed/);
  assert.match(source, /aria-controls="technical-bid-list"/);
  assert.match(source, /visibleBids\.map\(\(bid\) =>/);
  assert.match(source, /copy\.noMatchingBids/);
  assert.match(source, /aria-current=\{active \? "step" : undefined\}/);
  assert.match(source, /setActiveCriterionId\(criterion\.criterionId\)/);
  assert.match(source, /const activeCriterion = workspace\.criteria\[activeCriterionIndex\]/);
  assert.match(source, /copy\.criteriaNavigation/);
  assert.match(source, /copy\.criteriaEmpty/);
  assert.match(source, /if \(workspace\.criteria\.length === 0\)/);
  assert.match(source, /disabled=\{pendingBid !== null \|\| workspace\.criteria\.length === 0\}/);
  assert.match(source, /md:grid md:content-start md:overflow-visible/);
  assert.match(source, /className="grid content-start gap-4 rounded-xl border p-4"/);
  assert.match(source, /copy\.previousCriterion/);
  assert.match(source, /copy\.nextCriterion/);
  assert.match(source, /nextIncompleteCriterion/);
  assert.match(source, /disabled=\{!nextIncompleteCriterion\}/);
  assert.match(source, /workspace\.criteria\.slice\(activeCriterionIndex \+ 1\)[\s\S]*workspace\.criteria\.slice\(0, activeCriterionIndex\)/);
  assert.match(source, /copy\.criteriaProgress/);
  assert.match(source, /criterion\.evidenceRequired \? \(/);
  assert.match(source, /aria-required="true"/);
  // Owner request 11 Dec 2026 (UX plan step 4): optional evidence, the rationale and the clarification form show at
  // once instead of sitting in folds.
  assert.doesNotMatch(source, /<details className="group rounded-md border px-3 py-2">/);
  assert.match(source, /\{copy\.optionalEvidence\}/);
  assert.doesNotMatch(source, /<summary className="cursor-pointer font-medium">\{copy\.clarification\}<\/summary>/);
  assert.match(source, /const inputIssues: string\[\] = \[\]/);
  assert.match(source, /copy\.scoreMissing/);
  assert.match(source, /copy\.scoreOutOfRange/);
  assert.match(source, /criterion\.evidenceRequired && !draft\.evidence/);
  assert.match(source, /copy\.requiredEvidenceMissing/);
  assert.match(source, /role="status"[\s\S]*inputIssues\.map/);
  assert.match(source, /hasUnsavedScores/);
  assert.match(source, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(source, /markDirty\("tender-technical-scores"\)/);
  assert.match(source, /clearDirty\("tender-technical-scores"\)/);
  assert.equal((source.match(/markDirty\("tender-technical-scores"\);/g) ?? []).length, 5);
  assert.match(source, /markDirty\(`tender-clarification:\$\{selectedBid\.bidId\}`\)/);
  assert.match(source, /clearDirty\(`tender-clarification:\$\{bid\.bidId\}`\)/);
  assert.match(source, /copy\.unsavedPageChanges/);
  assert.doesNotMatch(source, /addEventListener\("beforeunload"/);
  assert.match(source, /onChange=\{\(\) => markDirty/);
  assert.match(source, /disabled=\{pendingBid === selectedBid\.bidId\}/);
  assert.match(source, /pendingClarificationBid === selectedBid\.bidId/);
  assert.match(source, /setSavedScores\(\(state\) => \(\{ \.\.\.state, \[bid\.bidId\]: \{ \.\.\.bidScores \} \}\)\)/);
  assert.match(source, /copy\.unsavedChanges/);
  assert.match(source, /if \(!cookie\) return null;[\s\S]*?try \{[\s\S]*?decodeURIComponent\(cookie\.slice\("blueprint-csrf="\.length\)\)[\s\S]*?catch \{[\s\S]*?return null;/);
  assert.match(source, /<details className="group rounded-xl border p-4" key=\{selectedBid\.bidId\} open>/);
  assert.match(source, /copy\.submissionMaterials/);
  assert.match(source, /copy\.submissionMaterialsCount/);
  assert.match(source, /group-open:rotate-180/);
  assert.match(source, /motion-reduce:transition-none/);
  assert.match(source, /<TenderPrivateFilePreview/);
  assert.match(source, /async function toggleCvPreview/);
  assert.match(source, /completeCriterionCount/);
  assert.match(source, /firstIncomplete\?\.criterionId/);
  assert.match(source, /const score = Number\(draft\?\.value\)/);
  assert.match(source, /score >= criterion\.minimumScore/);
  assert.match(source, /score <= criterion\.maximumScore/);
  assert.match(source, /Number\.isFinite\(score\)/);
  assert.match(source, /new Intl\.NumberFormat\(locale === "ar" \? "ar-EG" : "en-US"\)/);
  assert.match(source, /const formatScore = \(value: number\) =>/);
  assert.match(source, /const formatScoreBound = \(value: number\) =>/);
  assert.match(source, /min: formatScoreBound\(criterion\.minimumScore\)/);
  assert.match(source, /max: formatScoreBound\(criterion\.maximumScore\)/);
  assert.match(source, /weight: formatScoreBound\(criterion\.weight\)/);
  assert.match(source, /minimumFractionDigits: 1/);
  assert.match(source, /const formatPercentage = \(value: number\) =>/);
  assert.match(source, /if \(arabicLabel\?\.trim\(\)\) return arabicLabel/);
  assert.doesNotMatch(source, /companyId\.slice\(0, 8\)/);
  assert.doesNotMatch(source, /toFixed\(1\)/);
  assert.match(source, /<bdi dir="auto">\{member\.name\}<\/bdi>/);
  assert.match(source, /<bdi dir="auto">\{member\.role\}<\/bdi>/);
  assert.match(source, /<p dir="auto" className="whitespace-pre-wrap">\{request\.content\}<\/p>/);
});

test("criterion progress and navigation are localized in English and Arabic", async () => {
  const source = await readFile(locale, "utf8");
  const englishStart = source.indexOf("  en: {");
  const arabicStart = source.indexOf("  ar: {");
  assert.ok(englishStart >= 0 && arabicStart > englishStart, "expected both dashboard locales");
  const english = source.slice(englishStart, arabicStart);
  const arabic = source.slice(arabicStart);
  assert.match(english, /criteriaProgress: "\{complete\} of \{total\} criteria are complete"/);
  assert.match(english, /unsavedChanges: "Unsaved assessment changes\./);
  assert.match(english, /leaveUnsavedConfirm: "Your technical assessment has unsaved changes\./);
  assert.match(english, /unsavedPageChanges: "You have unsaved technical-review or clarification work/);
  assert.match(english, /criterionPosition: "Criterion \{current\} of \{total\}"/);
  assert.match(english, /previousCriterion: "Previous criterion"/);
  assert.match(english, /nextCriterion: "Next criterion"/);
  assert.match(english, /nextIncompleteCriterion: "Next incomplete"/);
  assert.match(english, /scoreMissing: "Enter a score for this criterion\."/);
  assert.match(english, /scoreOutOfRange: "The score must be between \{min\} and \{max\}\."/);
  assert.match(english, /requiredEvidenceMissing: "Select the evidence required by this criterion\."/);
  assert.match(english, /optionalEvidence: "Add supporting evidence \(optional\)"/);
  assert.match(english, /optionalEvidenceSelected: "Supporting evidence added \(optional\)"/);
  assert.match(english, /criteriaNavigation: "Assessment criteria"/);
  assert.match(english, /selectBid: "Choose a bid to review"/);
  assert.match(english, /filterBids: "Find and filter bids"/);
  assert.match(english, /searchBidsPlaceholder: "Search by bid number"/);
  assert.match(english, /showingBids: "Showing \{visible\} of \{total\} bids"/);
  assert.match(english, /noMatchingBids: "No bids match these filters"/);
  assert.match(english, /criterionPending: "Pending"/);
  assert.match(arabic, /criteriaProgress: "اكتمل \{complete\} من أصل \{total\} من المعايير"/);
  assert.match(arabic, /unsavedChanges: "لديك تغييرات تقييم غير محفوظة/);
  assert.match(arabic, /leaveUnsavedConfirm: "لديك تغييرات غير محفوظة في التقييم الفني/);
  assert.match(arabic, /unsavedPageChanges: "لديك تغييرات غير محفوظة في التقييم الفني أو طلب التوضيح/);
  assert.match(arabic, /criterionPosition: "المعيار \{current\} من \{total\}"/);
  assert.match(arabic, /previousCriterion: "المعيار السابق"/);
  assert.match(arabic, /nextCriterion: "المعيار التالي"/);
  assert.match(arabic, /nextIncompleteCriterion: "المعيار غير المكتمل التالي"/);
  assert.match(arabic, /scoreMissing: "أدخل درجة لهذا المعيار\."/);
  assert.match(arabic, /scoreOutOfRange: "يجب أن تكون الدرجة بين \{min\} و\{max\}\."/);
  assert.match(arabic, /requiredEvidenceMissing: "اختر المستند المؤيد المطلوب لهذا المعيار\."/);
  assert.match(arabic, /optionalEvidence: "إضافة مستند مؤيد \(اختياري\)"/);
  assert.match(arabic, /optionalEvidenceSelected: "تمت إضافة مستند مؤيد \(اختياري\)"/);
  assert.match(arabic, /criteriaNavigation: "معايير التقييم"/);
  assert.match(arabic, /selectBid: "اختر عرضًا فنيًا لمراجعته"/);
  assert.match(arabic, /filterBids: "البحث في العروض وتصفيتها"/);
  assert.match(arabic, /searchBidsPlaceholder: "ابحث برقم العرض"/);
  assert.match(arabic, /showingBids: "عرض \{visible\} من أصل \{total\} من العروض"/);
  assert.match(arabic, /noMatchingBids: "لا توجد عروض تطابق عوامل التصفية"/);
  assert.match(arabic, /criterionPending: "بانتظار الإدخال"/);
});

test("submission-material disclosure is localized in English and Arabic", async () => {
  const source = await readFile(locale, "utf8");
  const en = source.slice(source.indexOf("submissionMaterials:"), source.indexOf("team:", source.indexOf("submissionMaterials:")));
  const arStart = source.indexOf("submissionMaterials:", source.indexOf("submissionMaterials:") + 1);
  const ar = source.slice(arStart, source.indexOf("team:", arStart));
  assert.match(en, /submissionMaterials: "Submitted files and proposed team"/);
  assert.match(en, /submissionMaterialsCount: "\{files\} files · \{members\} team members"/);
  assert.match(ar, /submissionMaterials: "ملفات العرض وفريق العمل المقترح"/);
  assert.match(ar, /submissionMaterialsCount: "\{files\} ملفات · \{members\} أعضاء بالفريق"/);
});

test("technical criteria keep their optional Arabic label in the strict dashboard projection", async () => {
  const source = await readFile(dashboardData, "utf8");
  assert.match(source, /labelAr: item\.label_ar \?\? null/);
  assert.match(source, /typeof item\.label !== "string"/);
  assert.match(source, /item\.labelAr !== null && typeof item\.labelAr !== "string"/);
});

test("technical review has an account-locale loading state without bid or file details", async () => {
  const source = await readFile(loading, "utf8");
  assert.match(source, /cookies\(\)/);
  assert.match(source, /resolveDashboardLocale\(\(await cookies\(\)\)\.get\("ba_locale"\)\?\.value\)/);
  assert.match(source, /<div lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}[^>]*aria-busy="true"/);
  assert.match(source, /copy\.reviewLoadingTitle/);
  assert.match(source, /copy\.reviewLoadingDescription/);
  assert.doesNotMatch(source, /bidId|companyId|fileId|envelope|amount|price|storageKey/);

  const messages = await readFile(locale, "utf8");
  const englishStart = messages.indexOf("  en: {");
  const arabicStart = messages.indexOf("  ar: {");
  assert.ok(englishStart >= 0 && arabicStart > englishStart, "expected both dashboard locales");
  assert.match(messages.slice(englishStart, arabicStart), /reviewLoadingTitle: "Technical bid review"/);
  assert.match(messages.slice(englishStart, arabicStart), /reviewLoadingDescription: "Loading the authorized technical review workspace…"/);
  assert.match(messages.slice(arabicStart), /reviewLoadingTitle: "مراجعة العروض الفنية"/);
  assert.match(messages.slice(arabicStart), /reviewLoadingDescription: "جارٍ تحميل مساحة المراجعة الفنية المصرح بها…"/);
});

test("technical score submission rejects blank input before numeric conversion while accepting explicit zero", async () => {
  const source = await readFile(workspace, "utf8");
  const start = source.indexOf("  async function recordScore(");
  const end = source.indexOf("\n  }", start);
  const recordScore = source.slice(start, end);
  assert.match(recordScore, /score: parseTenderTechnicalScore\(bidScores\[criterion\.criterionId\]\?\.value\)/);
  assert.match(recordScore, /if \([\s\S]*?parsedScores\.some[\s\S]*?setMessage\(copy\.completeFields\);\s*return;\s*\}[\s\S]*?const payload = parsedScores\.map/);
  assert.match(recordScore, /score === null/);
  assert.match(recordScore, /score < criterion\.minimumScore/);
  assert.match(recordScore, /score > criterion\.maximumScore/);
  assert.match(recordScore, /criterion\.evidenceRequired && !evidenceFileVersionId/);
  assert.match(recordScore, /scores: payload/);
});

test("technical score parser preserves explicit zero and rejects blank or non-finite input", () => {
  assert.equal(parseTenderTechnicalScore(""), null);
  assert.equal(parseTenderTechnicalScore(" \t\n "), null);
  assert.equal(parseTenderTechnicalScore("0"), 0);
  assert.equal(parseTenderTechnicalScore("12.5"), 12.5);
  assert.equal(parseTenderTechnicalScore("Infinity"), null);
  assert.equal(parseTenderTechnicalScore("NaN"), null);
});
