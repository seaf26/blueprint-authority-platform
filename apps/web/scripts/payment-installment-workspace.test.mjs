import { approvePaymentIpcClaimAsOwner, headIpcPaymentEvidence, recordIpcPaymentInstallment, uploadIpcPaymentEvidence } from "../src/server/auth/dashboard-data.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const ids = {
  contract: "33333333-3333-4333-8333-333333333333",
  ipc: "11111111-1111-4111-8111-111111111111",
  command: "44444444-4444-4444-8444-444444444444",
  transfer: "55555555-5555-4555-8555-555555555555",
  evidence: "66666666-6666-4666-8666-666666666666",
  installment: "77777777-7777-4777-8777-777777777777",
  event: "88888888-8888-4888-8888-888888888888",
};
const sessionDependencies = {
  getSessionCredentials: async () => ({ access_token: "token", access_token_expires_at: new Date(Date.now() + 60_000).toISOString() }),
  refreshTokens: async () => null,
  rotateSession: async () => false,
};

test("IPC payment evidence HEAD returns scoped metadata without reading file bytes", async () => {
  let requestedMethod;
  const result = await headIpcPaymentEvidence("session", {
    ...sessionDependencies,
    requestIpcPaymentEvidence: async (_token, _contract, _ipc, _kind, _file, method) => {
      requestedMethod = method;
      return new Response(null, { status: 200, headers: {
        "Content-Type": "application/pdf", "Content-Length": "1234",
        "Content-Disposition": 'inline; filename="evidence.pdf"',
        "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff",
      } });
    },
  }, ids.contract, ids.ipc, "approved-payable", ids.evidence);
  assert.equal(requestedMethod, "HEAD");
  assert.equal(result.status, "ready");
  assert.equal(result.response.body, null);
});

test("IPC evidence upload keeps business and concurrency versions distinct", async () => {
  let requested;
  const result = await uploadIpcPaymentEvidence("session", {
    ...sessionDependencies,
    requestUploadIpcPaymentEvidence: async (_token, input) => {
      requested = input;
      return Response.json({ data: { fileVersionId: ids.evidence } }, { status: 201 });
    },
  }, {
    kind: "payment-transfer", contractId: ids.contract, ipcVersionId: ids.ipc,
    businessVersion: 2, expectedConcurrencyVersion: 7, commandId: ids.command,
    file: new File(["synthetic evidence"], "transfer.pdf", { type: "application/pdf" }),
  });
  assert.equal(result.status, "uploaded");
  assert.equal(requested.businessVersion, 2);
  assert.equal(requested.expectedConcurrencyVersion, 7);
  assert.notEqual(requested.businessVersion, requested.expectedConcurrencyVersion);
});

test("Owner payable instruction requires and forwards its exact amount, currency, evidence, and separate versions", async () => {
  let requested;
  const result = await approvePaymentIpcClaimAsOwner("session", {
    ...sessionDependencies,
    requestPaymentIpcOwnerApproval: async (_token, input) => {
      requested = input;
      return Response.json({ data: {
        reference: { resultId: ids.installment, eventId: ids.event }, outcome: "committed", status: "OwnerApproved", paymentStatus: "Unpaid",
        approvedPayableMinor: 50000, approvedPayableCurrency: "EGP", paymentAvailability: { status: "Available" },
      } }, { status: 202 });
    },
  }, {
    contractId: ids.contract, claimId: ids.ipc, commandId: ids.command, expectedBusinessVersion: 2,
    expectedConcurrencyVersion: 7, retryKey: `owner-approve:${ids.command}`, approvedPayableMinor: 50000,
    approvedPayableCurrency: "EGP", approvedPayableEvidenceFileVersionId: ids.evidence,
  });
  assert.equal(result.status, "instructed");
  assert.equal(requested.expectedBusinessVersion, 2);
  assert.equal(requested.expectedConcurrencyVersion, 7);
  assert.equal(requested.approvedPayableEvidenceFileVersionId, ids.evidence);
});

test("verified installment adapter sends exact explicit fields and rejects a conflict", async () => {
  let requested;
  const input = {
    contractId: ids.contract, ipcVersionId: ids.ipc, commandId: ids.command,
    businessVersion: 2, expectedConcurrencyVersion: 7, retryKey: `ipc-payment:${ids.command}`,
    transferReference: "BANK-REF-007", verifiedTransferId: ids.transfer, amountMinor: 2500, currency: "EGP",
    transferredAt: "2026-11-11T10:30:00+02:00", evidenceFileVersionIds: [ids.evidence],
  };
  const result = await recordIpcPaymentInstallment("session", {
    ...sessionDependencies,
    requestRecordIpcPaymentInstallment: async (_token, value) => {
      requested = value;
      return Response.json({ data: {
        reference: { recordType: "ipc-payment-installment", recordId: ids.installment, businessVersion: 1 },
        ipcVersionRef: { recordType: "ipc-version", recordId: ids.ipc, businessVersion: 2 },
        verifiedTransferId: ids.transfer, eventId: ids.event, outcome: "committed", paymentStatus: "PartiallyPaid",
        approvedPayableMinor: 10000, currency: "EGP", verifiedPaidMinor: 2500, balanceDueMinor: 7500, dueDate: null,
      } }, { status: 202 });
    },
  }, input);
  assert.equal(result.status, "recorded");
  assert.equal(requested.expectedConcurrencyVersion, 7);
  assert.equal(requested.transferredAt, input.transferredAt);
  assert.deepEqual(requested.evidenceFileVersionIds, [ids.evidence]);

  const conflict = await recordIpcPaymentInstallment("session", {
    ...sessionDependencies,
    requestRecordIpcPaymentInstallment: async () => Response.json({ error: { code: "VERSION_CONFLICT" } }, { status: 409 }),
  }, input);
  assert.equal(conflict.status, "conflict");
});

test("Owner and Finance forms preserve distinct versions, stable retries, exact files, and bilingual copy", async () => {
  const [owner, finance, position, commandHelper, evidenceRoute, recordRoute, bff, locale, apiDownload, webDownload, preview] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/owner-ipc-instruction-queue.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/ipc-payment-installment-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/ipc-payment-position.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/ipc-payment-command.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/ipc-versions/[ipcVersionId]/evidence/[evidenceKind]/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/ipc-versions/[ipcVersionId]/commands/record-verified-payment/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/server/auth/bff.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
    readFile(new URL("../../api/app/Modules/Payments/Services/DownloadIpcPaymentEvidence.php", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/contracts/[contractId]/ipc-versions/[ipcVersionId]/evidence/[evidenceKind]/[fileVersionId]/content/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/site/site-evidence-preview.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(owner, /businessVersion: item\.businessVersion,[\s\S]*?concurrencyVersion: item\.concurrencyVersion/);
  assert.match(owner, /stablePaymentCommandId/);
  assert.match(owner, /approvedPayableEvidenceFileVersionId: fileVersionId/);
  assert.match(finance, /expectedConcurrencyVersion: position\.recordVersion/);
  assert.match(finance, /stablePaymentCommandId/);
  assert.match(finance, /transferredAt: isoTransferDate/);
  assert.match(finance, /evidenceFileVersionIds: evidenceIds/);
  assert.match(finance, /paymentCsrfToken/);
  assert.match(finance, /fileContentFingerprint/);
  assert.match(owner, /fileContentFingerprint/);
  assert.match(commandHelper, /crypto\.subtle\.digest\("SHA-256", await file\.arrayBuffer\(\)\)/);
  assert.match(commandHelper, /export async function stablePaymentCommandId\([\s\S]*?catch \{\s*return null;\s*\}/);
  assert.match(commandHelper, /return JSON\.stringify\(\{ name: file\.name, size: file\.size, lastModified: file\.lastModified, type: file\.type, contentHash \}\)/);
  assert.doesNotMatch(commandHelper, /export function fileFingerprint\(file: File\)/);
  assert.match(finance, /fileKey = async \(file: File, index: number\) => `\$\{index\}:\$\{await fileContentFingerprint\(file\)\}`/);
  assert.match(finance, /readPaymentEvidenceVersion\(`transfer-evidence:\$\{ipcVersionId\}`, evidenceFingerprint\)/);
  assert.match(finance, /file: await fileContentFingerprint\(file\)/);
  assert.match(position, /stablePaymentCommandId\(scope, fingerprint\)/);
  assert.match(position, /if \(!commandId\) \{ setMessage\(copy\.receiptFailed\); return; \}/);
  assert.match(position, /const commandFacts = \{[\s\S]*?businessVersion: result\.position\.ipcVersionRef\.businessVersion,[\s\S]*?expectedConcurrencyVersion: result\.position\.recordVersion,[\s\S]*?paymentEventId,[\s\S]*?\};[\s\S]*?const fingerprint = JSON\.stringify\(commandFacts\);[\s\S]*?const scope = `payment-receipt:\$\{contractId\}:\$\{ipcVersionId\}:\$\{paymentEventId\}`/);
  assert.match(position, /clearPaymentCommandId\(scope, fingerprint\)/);
  assert.doesNotMatch(position, /receiptCommands\.current/);
  assert.match(position, /if \(!response\.ok \|\| !\["confirmed", "replayed"\][\s\S]*?return;[\s\S]*?await clearPaymentCommandId\(scope, fingerprint\)/);
  assert.ok(position.indexOf('if (!response.ok || !["confirmed", "replayed"]') < position.indexOf("await clearPaymentCommandId(scope, fingerprint)"));
  assert.match(finance, /readPaymentEvidenceVersion\([^\n]*evidenceFingerprint/);
  assert.match(owner, /readPaymentEvidenceVersion\(`payable-evidence:\$\{item\.claimId\}`, fingerprint\)/);
  assert.match(position, /position\.canVerifyInstallment\s*\?/);
  assert.match(position, /installment\.canConfirmReceipt/);
  assert.match(position, /ipc-payment-position:refresh/);
  assert.match(evidenceRoute, /requestHasTrustedOrigin\(request\)/);
  assert.match(evidenceRoute, /requestHasValidCsrf\(request\)/);
  assert.match(recordRoute, /expectedConcurrencyVersion/);
  assert.match(recordRoute, /Idempotency-Key/);
  assert.match(bff, /approved-payable/);
  assert.match(bff, /commands\/record-verified-payment/);
  assert.match(bff, /form\.append\("expectedConcurrencyVersion", String\(value\.expectedConcurrencyVersion\)\)/);
  // People enter amounts in the currency's main unit; the forms convert to exact minor units (see money-format.test.mjs).
  assert.match(locale, /Approved payable amount \(for example 142500\.00\)/);
  assert.match(locale, /قيمة المستحق المعتمد \(مثلًا 142500\.00\)/);
  assert.match(locale, /Transfer date and time with UTC offset/);
  assert.match(locale, /تاريخ ووقت التحويل مع فرق التوقيت عن UTC/);
  assert.match(apiDownload, /findOriginalVersionForOwnerScope/);
  assert.match(apiDownload, /scope'\]\['companyId'\]\s*\?\? null\) !== \$contract->ownerCompanyId/);
  assert.match(apiDownload, /evidence_file_version_ids/);
  assert.match(apiDownload, /download\.completed/);
  assert.match(webDownload, /downloadIpcPaymentEvidence/);
  assert.match(webDownload, /export async function HEAD\(/);
  assert.match(webDownload, /headIpcPaymentEvidence\(/);
  assert.match(webDownload, /new Response\(null, \{ status: 200, headers:/);
  assert.match(bff, /requestIpcPaymentEvidence:[\s\S]*?method, cache: "no-store"/);
  assert.match(position, /SiteEvidencePreview/);
  assert.match(finance, /SiteEvidencePreview/);
  assert.match(owner, /SiteEvidencePreview/);
  assert.match(preview, /SITE_EVIDENCE_PREVIEW_MAX_BYTES/);
  assert.match(preview, /response\.headers\.get\("content-type"\) !== "application\/octet-stream"/);
});

test("F-03 evidence cache identity includes file bytes when metadata is identical", async () => {
  const [commandHelper, finance, owner] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/ipc-payment-command.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/ipc-payment-installment-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/owner-ipc-instruction-queue.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(commandHelper, /crypto\.subtle\.digest\("SHA-256", await file\.arrayBuffer\(\)\)/);
  assert.match(commandHelper, /contentHash \}\)/);
  assert.doesNotMatch(commandHelper, /export function fileFingerprint\(file: File\)/);
  assert.match(finance, /file: await fileContentFingerprint\(file\)/);
  assert.match(finance, /readPaymentEvidenceVersion\([\s\S]*?evidenceFingerprint\)/);
  assert.match(owner, /fileContentFingerprint/);
  assert.match(owner, /readPaymentEvidenceVersion\(`payable-evidence:/);
});

test("F-03 Contractor receipt retry identity survives remount until confirmed or replayed", async () => {
  const [commandHelper, position] = await Promise.all([
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/ipc-payment-command.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/ipc-payment-position.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(commandHelper, /window\.sessionStorage\.getItem\(storageKey\)/);
  assert.match(commandHelper, /window\.sessionStorage\.setItem\(storageKey, created\)/);
  assert.match(position, /stablePaymentCommandId\(scope, fingerprint\)/);
  assert.match(position, /payment-receipt:\$\{contractId\}:\$\{ipcVersionId\}:\$\{paymentEventId\}/);
  assert.doesNotMatch(position, /receiptCommands\.current/);
  assert.match(position, /if \(!response\.ok \|\| !\["confirmed", "replayed"\][\s\S]*?return;[\s\S]*?await clearPaymentCommandId\(scope, fingerprint\)/);
});
