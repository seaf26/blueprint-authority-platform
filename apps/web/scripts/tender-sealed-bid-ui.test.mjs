import ts from "typescript";

import { loadMySealedTenderBid } from "../src/server/auth/dashboard-data.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const localePath = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);
const componentPath = new URL(
  "../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-bid-actions.tsx",
  import.meta.url,
);
const submitRoutePath = new URL("../src/app/api/tenders/[tenderId]/bids/submit/route.ts", import.meta.url);

function loadTypescript(path, mocks = {}) {
  const source = readFileSync(path, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const loaded = { exports: {} };
  const localRequire = (name) => mocks[name] ?? require(name);
  new Function("require", "module", "exports", outputText)(localRequire, loaded, loaded.exports);
  return loaded.exports;
}

const locale = loadTypescript(localePath);
const component = loadTypescript(componentPath, {
  "@/components/ui/button": { Button: () => null },
  "@/components/file-drop-input": { FileDropInput: () => null },
  "@/components/ui/card": {
    Card: () => null,
    CardContent: () => null,
    CardDescription: () => null,
    CardHeader: () => null,
    CardTitle: () => null,
  },
  "@/lib/i18n/dashboard-locale": locale,
  "@/lib/hooks/use-unsaved-dashboard-navigation": {
    useUnsavedDashboardNavigation: () => ({ hasUnsavedChanges: false, markDirty: () => undefined, clearDirty: () => undefined }),
  },
  "@/lib/i18n/project-date": { formatProjectDateTime: (value) => value },
  "./private-file-preview": { TenderPrivateFilePreview: () => null },
  "./tender-alternatives": { TenderAlternatives: () => null },
});
let submittedBidCommand = null;
const submitRoute = loadTypescript(submitRoutePath, {
  "next/server": {
    NextResponse: {
      json: (body, init) => new Response(JSON.stringify(body), init),
    },
  },
  "@/server/auth/bff": {
    readCookie: () => "synthetic-session",
    requestHasTrustedOrigin: () => true,
    requestHasValidCsrf: () => true,
    SESSION_COOKIE: "ba_session",
    submitSealedTenderBid: async (_handle, command) => {
      submittedBidCommand = command;
      return {
        status: "submitted",
        receipt: {
          recordId: "44000000-0000-4000-8000-000000000001",
          businessVersion: 1,
          serverReceivedAt: "2026-11-09T09:00:00.000Z",
        },
      };
    },
  },
});

test("sealed-bid rejection names the outstanding addenda in English", () => {
  assert.equal(
    component.sealedBidSubmissionErrorMessage("addenda-unacknowledged", [1, 3], locale.dashboardMessages.en.sealedBid, "en"),
    "Acknowledge issued addenda 1, 3 before submitting.",
  );
});

test("sealed-bid rejection names the outstanding addenda in Arabic with localized numerals", () => {
  const message = component.sealedBidSubmissionErrorMessage(
    "addenda-unacknowledged",
    [1, 3],
    locale.dashboardMessages.ar.sealedBid,
    "ar",
  );
  assert.match(message, /١، ٣/);
  assert.match(message, /الملاحق/);
});

test("stale or unknown acknowledgement details request a refresh, while other rejections stay generic", () => {
  const copy = locale.dashboardMessages.en.sealedBid;
  assert.equal(component.sealedBidSubmissionErrorMessage("addenda-unacknowledged", [], copy, "en"), copy.acknowledgementRequiredGeneric);
  assert.equal(component.sealedBidSubmissionErrorMessage("invalid", [1], copy, "en"), copy.rejected);
});

test("revision UI offers an optional encrypted financial replacement and submits its opaque selector", () => {
  const source = readFileSync(new URL("../src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-bid-actions.tsx", import.meta.url), "utf8");
  assert.ok(source.includes('data.set("envelope", "revision_financial")'));
  assert.match(source, /financial_envelope_id: revisionFinancialId \?\? financialId!?/);
  assert.ok(source.includes("revisionFinancialOptional"));
  assert.match(source, /initialBid\.revision && !revisionSubmitted/);
  assert.match(source, /initialBid\.financialEnvelopeId \? copy\.revisionFinancialOptional : copy\.revisionFinancialRequired/);
  assert.match(source, /revisionFileId && \(revisionFinancialId \|\| financialId\)/);
  assert.ok(source.includes("revisionFinancialRequired"));
  assert.match(source, /if \(!\(revisionFinancialId \|\| financialId\)\) return setMessage\(copy\.revisionChooseBothFiles\)/);
});

test("bid revisions identify outstanding addenda using localized addendum numbers", () => {
  const source = readFileSync(componentPath, "utf8");
  const revision = source.slice(source.indexOf("async function submitRevision("), source.indexOf("function addTeamMember()"));

  assert.match(revision, /sealedBidSubmissionErrorMessage\(result\.status, outstandingAddenda, copy, locale\)/);
});

test("named team CV retries keep one idempotency key per member until upload is confirmed", () => {
  const source = readFileSync(componentPath, "utf8");
  const upload = source.slice(source.indexOf("async function uploadTeamCv("), source.indexOf("return (\n    <Card>"));

  assert.match(source, /const teamCvCommands = useRef\(new Map<string, string>\(\)\)/);
  assert.match(upload, /teamCvCommands\.current\.get\(memberId\) \?\? crypto\.randomUUID\(\)/);
  assert.match(upload, /teamCvRetryFiles\.current\.get\(memberId\) \?\? selectedFile/);
  assert.match(upload, /Idempotency-Key": commandId/);
  assert.match(upload, /teamCvCommands\.current\.delete\(memberId\)/);
  assert.match(upload, /teamCvRetryFiles\.current\.delete\(memberId\)/);
});

test("sealed bid draft and revision forms guard unsent work without changing sealed envelope actions", () => {
  const source = readFileSync(componentPath, "utf8");
  assert.match(source, /useUnsavedDashboardNavigation\(copy\.leaveUnsavedConfirm\)/);
  assert.match(source, /markDirty\(draftDirtyKey\)/);
  assert.match(source, /clearDirty\(draftDirtyKey\)/);
  assert.match(source, /markDirty\(revisionDirtyKey\)/);
  assert.match(source, /clearDirty\(revisionDirtyKey\)/);
  assert.match(source, /copy\.unsavedChanges/);
  assert.match(source, /disabled=\{Boolean\(member\.cvFileVersionId\) \|\| teamUpload !== null \|\| pendingSubmit\}/);
  assert.match(locale.dashboardMessages.en.sealedBid.unsavedChanges, /sealed bid draft or revision/);
  assert.match(locale.dashboardMessages.ar.sealedBid.leaveUnsavedConfirm, /أعمال العرض غير المرسلة/);
  assert.match(source, /financial_envelope_id: financialId/);
});

test("sealed-bid BFF forwards the declared current package version", async () => {
  submittedBidCommand = null;
  const response = await submitRoute.POST(
    new Request("https://blueprint-authority.local/api/tenders/40000000-0000-4000-8000-000000000001/bids/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": "sealed-bid-package-version" },
      body: JSON.stringify({
        expected_concurrency_version: 3,
        business_version: 2,
        package_version: 2,
        technical_file_version_id: "41000000-0000-4000-8000-000000000001",
        financial_envelope_id: "42000000-0000-4000-8000-000000000001",
      }),
    }),
    { params: Promise.resolve({ tenderId: "40000000-0000-4000-8000-000000000001" }) },
  );

  assert.equal(response.status, 202);
  assert.equal(submittedBidCommand.packageVersion, 2);
});

test("sealed-bid BFF rejects missing or malformed package versions before invoking the command", async () => {
  const base = {
    expected_concurrency_version: 3,
    business_version: 2,
    technical_file_version_id: "41000000-0000-4000-8000-000000000001",
    financial_envelope_id: "42000000-0000-4000-8000-000000000001",
  };
  for (const packageVersion of [undefined, "2"]) {
    submittedBidCommand = null;
    const body = packageVersion === undefined ? base : { ...base, package_version: packageVersion };
    const response = await submitRoute.POST(
      new Request("https://blueprint-authority.local/api/tenders/40000000-0000-4000-8000-000000000001/bids/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": "sealed-bid-invalid-package-version" },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ tenderId: "40000000-0000-4000-8000-000000000001" }) },
    );
    assert.equal(response.status, 422);
    assert.equal(submittedBidCommand, null);
  }
});

test("own submitted-bid projection preserves the authoritative deadline version without financial material", async () => {
  const tenderId = "40000000-0000-0000-0000-000000000001";
  const result = await loadMySealedTenderBid(
    "synthetic-session",
    {
      getSessionCredentials: async () => ({
        access_token: "synthetic-access-token",
        refresh_token: "synthetic-refresh-token",
        access_token_id: "synthetic-token-id",
        access_token_expires_at: "2030-01-01T00:00:00.000Z",
        refresh_token_expires_at: null,
        expires_in: 300,
      }),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestMySealedTenderBid: async () =>
        Response.json({
          data: {
            tender_id: tenderId,
            package_business_version: 2,
            package_record_version: 3,
            draft_id: null,
            status: "submitted",
            technical_file_version_id: "41000000-0000-4000-8000-000000000001",
            financial_envelope_id: "42000000-0000-4000-8000-000000000001",
            draft_team_members: [],
            team_members: [
              {
                member_id: "43000000-0000-4000-8000-000000000001",
                bid_id: "44000000-0000-4000-8000-000000000001",
                bid_version: 2,
                name: "Synthetic Site Manager",
                role: "Site Manager",
                cv_file_version_id: "45000000-0000-4000-8000-000000000001",
                cv_version: 1,
              },
            ],
            receipt: {
              record_type: "tender.bid",
              record_id: "44000000-0000-4000-8000-000000000001",
              business_version: 1,
              server_received_at: "2026-11-09T09:00:00.000Z",
            },
            revision: {
              current_bid_id: "44000000-0000-4000-8000-000000000001",
              current_bid_version: 2,
              expected_concurrency_version: 2,
              deadline_at: "2026-11-10T09:00:00.000Z",
              deadline_version: 3,
            },
          },
        }),
    },
    tenderId,
  );

  assert.equal(result.status, "ready");
  assert.equal(result.bid.revision.deadlineVersion, 3);
  assert.equal(JSON.stringify(result.bid).includes("ciphertext"), false);
  assert.equal(JSON.stringify(result.bid).includes("financial_amount"), false);
});

test("technical-only local preview receipt remains visible without a financial envelope", async () => {
  const tenderId = "d98ee275-8ab8-454a-bdc2-91be8b7453f6";
  const result = await loadMySealedTenderBid(
    "synthetic-session",
    {
      getSessionCredentials: async () => ({
        access_token: "synthetic-access-token",
        refresh_token: "synthetic-refresh-token",
        access_token_id: "synthetic-token-id",
        access_token_expires_at: "2030-01-01T00:00:00.000Z",
        refresh_token_expires_at: null,
        expires_in: 300,
      }),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestMySealedTenderBid: async () =>
        Response.json({
          data: {
            tender_id: tenderId,
            package_business_version: 1,
            package_record_version: 1,
            draft_id: "e3000000-0000-4000-8000-000000000705",
            status: "submitted",
            technical_file_version_id: "e3000000-0000-4000-8000-000000000706",
            financial_envelope_id: null,
            draft_team_members: [],
            team_members: [
              {
                member_id: "e3000000-0000-4000-8000-000000000710",
                bid_id: "e3000000-0000-4000-8000-000000000705",
                bid_version: 1,
                name: "Mariam Adel",
                role: "Technical Lead",
                cv_file_version_id: "e3000000-0000-4000-8000-000000000707",
                cv_version: 1,
              },
            ],
            receipt: {
              record_type: "tender.bid",
              record_id: "e3000000-0000-4000-8000-000000000705",
              business_version: 1,
              server_received_at: "2026-11-09T09:00:00.000Z",
            },
            revision: {
              current_bid_id: "e3000000-0000-4000-8000-000000000705",
              current_bid_version: 1,
              expected_concurrency_version: 1,
              deadline_at: "2026-11-10T09:00:00.000Z",
              deadline_version: 1,
            },
          },
        }),
    },
    tenderId,
  );

  assert.equal(result.status, "ready");
  assert.equal(result.bid.financialEnvelopeId, null);
  assert.equal(result.bid.receipt.recordId, "e3000000-0000-4000-8000-000000000705");
  assert.equal(result.bid.receipt.serverReceivedAt, "2026-11-09T09:00:00.000Z");
  assert.equal(JSON.stringify(result.bid).includes("financial_amount"), false);
  assert.equal(JSON.stringify(result.bid).includes("ciphertext"), false);

  const componentSource = readFileSync(componentPath, "utf8");
  assert.match(componentSource, /\{receipt \? \(/);
  assert.match(componentSource, /\{receipt \? \([\s\S]*?initialBid\.revision && !revisionSubmitted/);
  for (const copy of [locale.dashboardMessages.en.sealedBid, locale.dashboardMessages.ar.sealedBid]) {
    assert.equal(typeof copy.receipt, "string");
    assert.ok(copy.receipt.trim());
  }
});
