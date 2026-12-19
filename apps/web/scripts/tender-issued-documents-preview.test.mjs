import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const pageFile = new URL("../src/app/(main)/dashboard/tenders/[tenderId]/documents/page.tsx", import.meta.url);
const documentsLoadingFile = new URL("../src/app/(main)/dashboard/tenders/[tenderId]/documents/loading.tsx", import.meta.url);
const addendaLoadingFile = new URL("../src/app/(main)/dashboard/tenders/[tenderId]/addenda/loading.tsx", import.meta.url);
const actionsFile = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-document-actions.tsx",
  import.meta.url,
);
const previewFile = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/documents/private-file-preview.tsx",
  import.meta.url,
);
const downloadRouteFile = new URL(
  "../src/app/api/tenders/[tenderId]/documents/[fileVersionId]/download/route.ts",
  import.meta.url,
);

test("package and addendum files preview through the existing exact-file route", async () => {
  const page = await readFile(pageFile, "utf8");
  const actions = await readFile(actionsFile, "utf8");
  const preview = await readFile(previewFile, "utf8");
  const route = await readFile(downloadRouteFile, "utf8");

  assert.match(page, /<TenderIssuedFilePreview[\s\S]*?fileVersionId=\{document\.fileVersionId\}/);
  assert.match(actions, /<TenderIssuedFilePreview[\s\S]*?fileVersionId=\{fileVersionId\}/);
  assert.match(preview, /readBoundedPrivateFilePreview\(response(, undefined, \{ spreadsheets: true, cad: true \})?\)/);
  assert.match(preview, /\/documents\/\$\{encodeURIComponent\(fileVersionId\)\}\/download/);
  assert.match(preview, /credentials: "same-origin"/);
  assert.match(route, /downloadTenderDocument\(handle, tenderId, fileVersionId\)/);
  assert.match(route, /Cache-Control.*private, no-store/);
});

test("preview lifecycle, fallback download, and localization remain available", async () => {
  const locale = await readFile(localeFile, "utf8");
  const preview = await readFile(previewFile, "utf8");
  const actions = await readFile(actionsFile, "utf8");

  assert.match(locale, /previewFile: "Preview file"/);
  assert.match(locale, /previewFile: "معاينة الملف"/);
  assert.match(locale, /previewUnsupported:/);
  assert.match(locale, /previewFailed:/);
  assert.match(preview, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
  assert.match(preview, /URL\.createObjectURL/);
  assert.match(preview, /URL\.revokeObjectURL/);
  // 10 Dec 2026 owner rule: files open by themselves as they scroll into view, all at once if wanted.
  assert.match(preview, /useOpenOnView<HTMLDivElement>\(openOnView, \(\) => void loadPreview\(\)\)/);
  assert.doesNotMatch(preview, /PREVIEW_OPEN_EVENT/);
  assert.match(preview, /pendingRequest\.current\?\.abort\(\)/);
  assert.match(preview, /currentRequest !== requestNumber\.current/);
  assert.match(preview, /<iframe[\s\S]*?title=\{copy\.previewTitle/);
  assert.match(preview, /aria-label=\{`\$\{preview \? copy\.closePreview : copy\.previewFile\}: \$\{fileLabel\}`\}/);
  assert.match(preview, /<a href=\{fileUrl\} aria-label=\{`\$\{copy\.download\}: \$\{fileLabel\}`\}/);
  assert.match(preview, /dir="auto"/);
  assert.match(preview, /copy\.download/);
  assert.doesNotMatch(preview, /target="_blank"/);
  assert.match(actions, /function acknowledge\(/);
  assert.match(actions, /<TenderIssuedFilePreview[\s\S]*?fileVersionId=\{fileVersionId\}/);
});

test("issued documents and addenda have localized RTL-aware loading states", async () => {
  const [locale, documentsLoading, addendaLoading] = await Promise.all([
    readFile(localeFile, "utf8"),
    readFile(documentsLoadingFile, "utf8"),
    readFile(addendaLoadingFile, "utf8"),
  ]);

  assert.match(locale, /loading: "Loading issued Tender documents…"/);
  assert.match(locale, /loading: "جارٍ تحميل مستندات المناقصة الصادرة…"/);
  assert.match(locale, /addendaLoading: "Loading issued Tender addenda…"/);
  assert.match(locale, /addendaLoading: "جارٍ تحميل ملاحق المناقصة الصادرة…"/);
  assert.match(locale, /title: "Issued Tender documents"/);
  assert.match(locale, /title: "مستندات المناقصة الصادرة"/);
  assert.match(locale, /addendaTitle: "Issued addenda"/);
  assert.match(locale, /addendaTitle: "الملاحق الصادرة"/);

  for (const source of [documentsLoading, addendaLoading]) {
    assert.match(source, /resolveDashboardLocale\(\(await cookies\(\)\)\.get\("ba_locale"\)/);
    assert.match(source, /lang=\{locale\} dir=\{locale === "ar" \? "rtl" : "ltr"\}/);
    assert.match(source, /aria-busy="true"/);
    assert.doesNotMatch(
      source,
      /fileVersion|filename|fileName|documentName|\bname\b|company|bidder|registration|bid|envelope|price|amount|currency|rate|financial|sealedBid|ciphertext|storageKey|storage/i,
    );
  }
  assert.match(documentsLoading, /<CardTitle>\{copy\.title\}<\/CardTitle>/);
  assert.match(documentsLoading, /<CardDescription>\{copy\.loading\}<\/CardDescription>/);
  assert.match(addendaLoading, /<CardTitle>\{copy\.addendaTitle\}<\/CardTitle>/);
  assert.match(addendaLoading, /<CardDescription>\{copy\.addendaLoading\}<\/CardDescription>/);
  assert.match(addendaLoading, /dashboardMessages\[locale\]\.issuedDocuments/);
});

test("prequalification dossier previews the exact submitted evidence through its existing private route", async () => {
  const workspaceFile = new URL(
    "../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/tender-review-workspace.tsx",
    import.meta.url,
  );
  const prequalificationRouteFile = new URL(
    "../src/app/api/tenders/[tenderId]/prequalification/evidence/[fileVersionId]/download/route.ts",
    import.meta.url,
  );
  const locale = await readFile(localeFile, "utf8");
  const workspace = await readFile(workspaceFile, "utf8");
  const preview = await readFile(previewFile, "utf8");
  const route = await readFile(prequalificationRouteFile, "utf8");

  assert.match(workspace, /<TenderPrivateFilePreview[\s\S]*?fileUrl=\{`\/api\/tenders\/\$\{encodeURIComponent\(tenderId\)\}\/prequalification\/evidence\/\$\{encodeURIComponent\(item\.fileVersionId\)\}\/download`\}/);
  assert.match(preview, /privateUrl\.origin !== window\.location\.origin/);
  assert.match(preview, /const approvedRoutes = \[/);
  assert.match(preview, /privateUrl\.pathname\)/);
  assert.match(preview, /const safePath = privateUrl\.pathname/);
  assert.match(preview, /fetch\(safePath,\s*\{/);
  assert.match(preview, /<a href=\{fileUrl\} aria-label=\{`\$\{copy\.download\}: \$\{fileLabel\}`\}/);
  assert.match(preview, /\{copy\.download\}/);
  assert.match(route, /downloadTenderPrequalificationEvidence\(handle, tenderId, fileVersionId\)/);
  assert.match(locale, /previewFile: "Preview file"/);
  assert.match(locale, /previewFile: "معاينة الملف"/);
  assert.match(locale, /companyRegistration: "Commercial registration"/);
  assert.match(locale, /companyRegistration: "السجل التجاري"/);
});

test("technical bid workspace previews the selected bid only through its audited technical-document route", async () => {
  const technicalWorkspaceFile = new URL(
    "../src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/technical-review-workspace.tsx",
    import.meta.url,
  );
  const technicalRouteFile = new URL(
    "../src/app/api/tenders/[tenderId]/bids/[bidId]/technical-document/route.ts",
    import.meta.url,
  );
  const workspace = await readFile(technicalWorkspaceFile, "utf8");
  const route = await readFile(technicalRouteFile, "utf8");
  const locale = await readFile(localeFile, "utf8");

  assert.match(workspace, /<TenderPrivateFilePreview[\s\S]*?key=\{selectedBid\.bidId\}[\s\S]*?\/bids\/\$\{encodeURIComponent\(selectedBid\.bidId\)\}\/technical-document/);
  assert.match(route, /downloadTenderTechnicalBid\(handle, tenderId, bidId\)/);
  assert.match(route, /Content-Type.*application\/octet-stream/);
  assert.match(route, /Cache-Control.*private, no-store/);
  assert.match(locale, /previewTechnicalDocument: "Preview technical submission"/);
  assert.match(locale, /previewTechnicalDocument: "معاينة العرض الفني"/);
  assert.match(workspace, /copy\.unsupportedTechnicalDocument/);
  assert.match(workspace, /copy\.failedTechnicalDocument/);
});

test("a Contractor can preview only its received technical file and named-team CVs", async () => {
  const bidActions = await readFile(
    new URL("../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-bid-actions.tsx", import.meta.url),
    "utf8",
  );
  const documentsPage = await readFile(
    new URL("../src/app/(main)/dashboard/tenders/[tenderId]/documents/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(bidActions, /\{receipt \? \([\s\S]*?<TenderPrivateFilePreview/);
  assert.match(bidActions, /receipt\.recordId\)\}\/technical-document/);
  assert.match(bidActions, /team-members\/\$\{encodeURIComponent\(member\.memberId\)\}\/cv/);
  assert.match(bidActions, /<TenderPrivateFilePreview/);
  assert.match(documentsPage, /previewCopy=\{\{[\s\S]*?closePreview: copy\.closePreview[\s\S]*?previewUnsupported: copy\.previewUnsupported/);
  assert.doesNotMatch(bidActions, /financial-envelope|financial.*document|financial.*preview/i);
});

test("an open bid draft previews only saved technical evidence and named-team CVs through the own-file route", async () => {
  const bidActions = await readFile(
    new URL("../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-bid-actions.tsx", import.meta.url),
    "utf8",
  );
  const route = await readFile(
    new URL("../src/app/api/tenders/[tenderId]/bids/my/evidence/[fileVersionId]/download/route.ts", import.meta.url),
    "utf8",
  );
  const preview = await readFile(
    new URL("../src/app/(main)/dashboard/tenders/[tenderId]/documents/private-file-preview.tsx", import.meta.url),
    "utf8",
  );

  assert.match(bidActions, /\{receipt \? \([\s\S]*?\) : \([\s\S]*?fileUrl=\{`\/api\/tenders\/\$\{encodeURIComponent\(tenderId\)\}\/bids\/my\/evidence\/\$\{encodeURIComponent\(fileVersionId\)\}\/download`\}/);
  assert.match(bidActions, /member\.cvFileVersionId \? \([\s\S]*?\/bids\/my\/evidence\/\$\{encodeURIComponent\(member\.cvFileVersionId\)\}\/download/);
  assert.match(route, /downloadOwnTenderBidDraftEvidence\(handle, tenderId, fileVersionId\)/);
  assert.match(route, /Cache-Control.*private, no-store/);
  assert.match(preview, /bids\/my\/evidence/);
  assert.match(bidActions, /draftPreviewLabel, \{ file: copy\.technical \}/);
  assert.match(bidActions, /draftPreviewLabel, \{ file: interpolate\(copy\.cvFor/);
  assert.match(await readFile(localeFile, "utf8"), /draftPreviewLabel: "Draft preview · \{file\}"/);
  assert.match(await readFile(localeFile, "utf8"), /draftPreviewLabel: "معاينة المسودة · \{file\}"/);
  assert.doesNotMatch(bidActions, /financial-envelope|financial.*document|financial.*preview/i);
});

test("malformed CSRF cookie does not escape the sealed-bid interaction", async () => {
  const bidActions = await readFile(
    new URL("../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-bid-actions.tsx", import.meta.url),
    "utf8",
  );
  assert.match(bidActions, /if \(!cookie\) return null;[\s\S]*?try \{[\s\S]*?decodeURIComponent\(cookie\.slice\("blueprint-csrf="\.length\)\)[\s\S]*?catch \{[\s\S]*?return null;/);
});
