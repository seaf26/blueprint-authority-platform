import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { loadContractFieldDocumentHistory } from "../src/server/auth/dashboard-data.mjs";

const contractId = "00000000-0000-4000-8000-000000000501";
const shopDrawingId = "00000000-0000-4000-8000-000000000502";
const designRevisionId = "00000000-0000-4000-8000-000000000503";
const fileVersionId = "00000000-0000-4000-8000-000000000504";
const handoverPage = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/handover/page.tsx", import.meta.url);
const localeFile = new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url);

function response(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function session() {
  return {
    access_token: "server-access-token",
    refresh_token: "refresh-token",
    access_token_id: "token-id",
    access_token_expires_at: "2030-01-01T00:00:00.000Z",
    refresh_token_expires_at: null,
    expires_in: 300,
  };
}

test("field-document history only accepts exact not-for-site-use references", async () => {
  const result = await loadContractFieldDocumentHistory(
    "opaque-session",
    {
      getSessionCredentials: async () => session(),
      refreshTokens: async () => null,
      rotateSession: async () => false,
      requestFieldDocumentHistory: async (token, id) => {
        assert.equal(token, "server-access-token");
        assert.equal(id, contractId);
        return response(200, {
          programme_status: "PendingApproval",
          data: [
            {
              discipline: "structural",
              shop_revision: { record_type: "shop-drawing", record_id: shopDrawingId, business_version: 2 },
              design_revision: {
                record_type: "design.drawing-revision",
                record_id: designRevisionId,
                business_version: 4,
              },
              design_revision_id: designRevisionId,
              file_version_id: fileVersionId,
              field_eligible: false,
              site_use: "not-for-site-use",
              reason: "design-source-not-current",
            },
          ],
        });
      },
    },
    contractId,
  );

  assert.deepEqual(result, {
    status: "ready",
    programmeStatus: "PendingApproval",
    documents: [
      {
        discipline: "structural",
        shopDrawingId,
        shopDrawingBusinessVersion: 2,
        designRevisionId,
        designRevisionBusinessVersion: 4,
        fileVersionId,
        reason: "design-source-not-current",
      },
    ],
  });
});

test("field-document history fails closed for malformed or unknown status values", async () => {
  const dependencies = {
    getSessionCredentials: async () => session(),
    refreshTokens: async () => null,
    rotateSession: async () => false,
    requestFieldDocumentHistory: async () =>
      response(200, {
        programme_status: "PendingApproval",
        data: [
          {
            discipline: "structural",
            shop_revision: { record_type: "shop-drawing", record_id: shopDrawingId, business_version: 2 },
            design_revision: {
              record_type: "design.drawing-revision",
              record_id: designRevisionId,
              business_version: 4,
            },
            design_revision_id: designRevisionId,
            file_version_id: fileVersionId,
            field_eligible: true,
            site_use: "not-for-site-use",
            reason: "design-source-not-current",
          },
        ],
      }),
  };

  assert.deepEqual(
    await loadContractFieldDocumentHistory("opaque-session", dependencies, contractId),
    { status: "unavailable" },
  );
  assert.deepEqual(await loadContractFieldDocumentHistory("opaque-session", dependencies, "not-a-uuid"), {
    status: "inaccessible",
  });
});

test("Contract handover presents not-for-site-use history separately from field-ready drawings", async () => {
  const [page, locale] = await Promise.all([readFile(handoverPage, "utf8"), readFile(localeFile, "utf8")]);
  const start = page.indexOf("<Card>\n        <CardHeader>\n          <CardTitle>{copy.fieldHistoryTitle}");
  const end = page.indexOf("</Card>", start);
  const historyPanel = start >= 0 && end >= start ? page.slice(start, end) : "";

  assert.match(page, /contractFieldDocumentHistory\(handle, contractId\)/);
  assert.match(page, /fieldDocumentHistory\.status === "unauthenticated"/);
  assert.match(historyPanel, /fieldDocumentHistory\.documents\.map/);
  assert.match(historyPanel, /copy\.fieldHistoryNotForSiteUse/);
  assert.match(historyPanel, /copy\.fieldHistoryReasons\[document\.reason\]/);
  assert.match(historyPanel, /<details className="text-muted-foreground mt-3 text-xs">/);
  assert.match(historyPanel, /document\.fileVersionId/);
  assert.doesNotMatch(historyPanel, /<SiteEvidencePreview/);
  assert.match(locale, /fieldHistoryTitle: "Historical drawings — not for site use"/);
  assert.match(locale, /fieldHistoryTitle: "رسومات سابقة — غير صالحة للاستخدام بالموقع"/);
});
