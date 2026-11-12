import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  loadMySiteInspectionRequests,
  loadPaymentIpcClaimOptions,
  loadProjectContracts,
  loadProjectDesignDrawingRevisions,
  loadSiteInspection,
  loadTenderOpportunities,
} from "../../apps/web/src/server/auth/dashboard-data.mjs";

const fixture = (name) => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8"));
const session = {
  access_token: "synthetic-access-token",
  refresh_token: "synthetic-refresh-token",
  access_token_id: "synthetic-token-id",
  access_token_expires_at: "2030-01-01T00:00:00.000Z",
  refresh_token_expires_at: null,
  expires_in: 300,
};

test("phase adapter fixtures stay pinned to their reviewed identity and schema version", () => {
  for (const [name, fixtureId] of [
    ["design.fixture.json", "FX-DESIGN-001"],
    ["tender.fixture.json", "FX-TENDER-001"],
    ["contracts-phase.fixture.json", "FX-CONTRACTS-PHASE-001"],
    ["site.fixture.json", "FX-SITE-001"],
  ]) {
    const source = fixture(name);
    assert.equal(source.fixtureId, fixtureId, `${name} fixtureId`);
    assert.equal(source.schemaVersion, 1, `${name} schemaVersion`);
  }
});

function adapter(requestName, body) {
  return {
    getSessionCredentials: async () => session,
    refreshTokens: async () => null,
    rotateSession: async () => false,
    [requestName]: async () => Response.json(body),
  };
}

test("phase fixture identities and business states survive the web API adapters", async (t) => {
  await t.test("Design revision ID, state, and version are preserved", async () => {
    const design = fixture("design.fixture.json");
    const record = design.facts.records.find((item) => item.state === "pending-ceo-approval");
    const revision = record.currentRevision;
    const body = {
      data: {
        project_id: record.scope.projectId,
        drawing_id: revision.drawingId,
        can_submit: false,
        revisions: [
          {
            revision_id: revision.revisionId,
            drawing_id: revision.drawingId,
            revision_code: revision.revisionCode,
            supersedes_revision_id: null,
            superseded_by: null,
            status: record.state,
            file_version_id: revision.sourceEvidence.fileVersionId,
            evidence_uploader_actor_id: null,
            evidence_uploaded_at: null,
            submission_id: null,
            submitted_at: null,
            can_raise_comment: false,
            record_version: record.versions.recordVersion,
            business_version: revision.businessVersion,
            decision_history: {
              technical_signoff: {
                record_id: "12000000-0000-4000-8000-000000000901",
                revision_id: revision.revisionId,
                signed_by_customer_account_id: "30000000-0000-4000-8000-000000000901",
                source_business_version: revision.businessVersion - 1,
                result_business_version: revision.businessVersion,
                result_record_version: record.versions.recordVersion,
                recorded_at: "2026-10-23T08:00:00.000Z",
              },
              ceo_decision: null,
            },
            created_at: "2026-10-23T08:00:00.000Z",
          },
        ],
      },
    };

    const result = await loadProjectDesignDrawingRevisions(
      "synthetic-session",
      adapter("requestRevisions", body),
      record.scope.projectId,
      revision.drawingId,
    );

    assert.equal(result.status, "ready");
    assert.equal(result.revisions[0].revisionId, revision.revisionId);
    assert.equal(result.revisions[0].status, record.state);
    assert.equal(result.revisions[0].supersedesRevisionId, null);
    assert.equal(result.revisions[0].supersededBy, null);
    assert.equal(result.revisions[0].recordVersion, record.versions.recordVersion);
    assert.equal(result.revisions[0].businessVersion, revision.businessVersion);
  });

  await t.test("Tender registration state is represented by the opportunity adapter", async () => {
    const tender = fixture("tender.fixture.json");
    const packageRecord = tender.facts.package;
    const registration = tender.facts.registrations.find((item) => item.packageId === packageRecord.id);
    const requiredEvidence = tender.facts.prequalification.requiredEvidenceKinds;
    const registered = registration.status === "registered";
    const body = {
      data: [
        {
          tender_id: packageRecord.id,
          project_id: packageRecord.scope.projectId,
          package_number: packageRecord.packageNumber,
          project_label: "Synthetic phase integration project",
          business_version: packageRecord.businessVersion,
          record_version: packageRecord.concurrencyVersion,
          registered,
          can_register: false,
          scope: { kind: "sections", sections: [packageRecord.sectionNumber] },
          issued_at: packageRecord.issuedAt,
          initial_deadline: packageRecord.prequalificationDeadline,
          resubmission_deadline: tender.facts.prequalification.resubmissionDeadline,
          bid_deadline: packageRecord.bidDeadline,
          required_evidence: requiredEvidence,
          accepted_evidence_formats: Object.fromEntries(requiredEvidence.map((kind) => [kind, ["application/pdf"]])),
          required_evidence_expiry: tender.facts.prequalification.requiredEvidenceExpiry,
        },
      ],
    };

    const result = await loadTenderOpportunities(
      "synthetic-session",
      adapter("requestTenderOpportunities", body),
    );

    assert.equal(result.status, "ready");
    assert.equal(result.opportunities[0].tenderId, packageRecord.id);
    assert.equal(result.opportunities[0].projectId, packageRecord.scope.projectId);
    assert.equal(result.opportunities[0].businessVersion, packageRecord.businessVersion);
    assert.equal(result.opportunities[0].recordVersion, packageRecord.concurrencyVersion);
    assert.equal(result.opportunities[0].registered, registered);
    assert.equal(registered, true);
  });

  await t.test("Contract ID and state are preserved", async () => {
    const contracts = fixture("contracts-phase.fixture.json");
    const contract = contracts.facts.contracts[0];
    const body = {
      data: [
        {
          contract_id: contract.ref.recordId,
          business_version: contract.ref.businessVersion,
          state: contract.state,
          programme_status: "BaselineLocked",
          site_activation: "Locked",
        },
      ],
    };

    const result = await loadProjectContracts(
      "synthetic-session",
      adapter("requestContracts", body),
      contract.scope.projectId,
    );

    assert.equal(result.status, "ready");
    assert.equal(result.contracts[0].id, contract.ref.recordId);
    assert.equal(result.contracts[0].state, contract.state);
    assert.equal(result.contracts[0].businessVersion, contract.ref.businessVersion);
  });

  await t.test("Site inspection ID and submitted state are preserved", async () => {
    const site = fixture("site.fixture.json");
    const record = site.facts.records.find((item) => item.state === "submitted");
    const projection = {
      ref: record.ref,
      scope: { projectId: record.scope.projectId, contractId: record.scope.contractId },
      workItemId: "00000000-0000-4000-8000-000000000099",
      locationGrid: record.locationGrid,
      activity: record.activity,
      inspectionType: record.inspectionType,
      discipline: record.discipline,
      state: record.state,
      submittedAt: "2026-10-23T08:00:00.000Z",
      dueAt: null,
      originalDueAt: null,
      adjustedDueAt: null,
      drawingRef: record.drawingRef,
      evidenceFileVersionIds: [],
      correctionHistory: [
        {
          ref: record.ref,
          predecessorRef: null,
          state: record.state,
          gradeCDecision: null,
          gradeABOutcome: null,
          gradeDDecision: null,
        },
      ],
    };
    const input = {
      projectId: record.scope.projectId,
      contractId: record.scope.contractId,
      inspectionId: record.ref.recordId,
    };

    const result = await loadMySiteInspectionRequests(
      "synthetic-session",
      adapter("requestMySiteInspectionRequests", { data: { items: [projection] } }),
      input.contractId,
    );

    assert.equal(result.status, "ready");
    assert.equal(result.items[0].ref.recordId, record.ref.recordId);
    assert.equal(result.items[0].ref.businessVersion, record.ref.businessVersion);
    assert.equal(result.items[0].state, record.state);

    const mismatched = await loadSiteInspection(
      "synthetic-session",
      adapter("requestSiteInspection", {
        data: { ...projection, ref: { ...record.ref, recordId: "00000000-0000-4000-8000-000000000098" } },
      }),
      input,
    );
    assert.deepEqual(mismatched, { status: "unavailable" });

    const mismatchedScope = await loadSiteInspection(
      "synthetic-session",
      adapter("requestSiteInspection", {
        data: {
          ...projection,
          scope: { ...projection.scope, contractId: "00000000-0000-4000-8000-000000000096" },
        },
      }),
      input,
    );
    assert.deepEqual(mismatchedScope, { status: "unavailable" });

    const mismatchedHistoryVersion = await loadSiteInspection(
      "synthetic-session",
      adapter("requestSiteInspection", {
        data: {
          ...projection,
          correctionHistory: [
            {
              ...projection.correctionHistory[0],
              ref: { ...record.ref, businessVersion: record.ref.businessVersion + 1 },
            },
          ],
        },
      }),
      input,
    );
    assert.deepEqual(mismatchedHistoryVersion, { status: "unavailable" });
  });

  await t.test("Payment claim option preserves the accepted Grade A source references", async () => {
    const site = fixture("site.fixture.json");
    const decision = site.facts.gradeDecisions.find((item) => item.grade === "A");
    const quantity = site.facts.acceptedQuantities.find(
      (item) => item.decisionRef.recordId === decision.ref.recordId,
    );
    const body = {
      items: [
        {
          acceptedQuantityRef: quantity.ref,
          gradeDecisionRef: decision.ref,
          inspectionRef: decision.irRef,
          workItemRef: "00000000-0000-4000-8000-000000000097",
          workItemCode: quantity.workItemRef,
          grade: decision.grade,
          acceptedQuantity: String(quantity.verifiedQuantity),
          alreadyClaimedQuantity: "0",
          remainingClaimableQuantity: String(quantity.verifiedQuantity),
          unit: quantity.unit,
          conditions: [],
          evidenceFileVersionIds: decision.evidenceRefs.map((item) => item.fileVersionId),
        },
      ],
    };

    const result = await loadPaymentIpcClaimOptions(
      "synthetic-session",
      adapter("requestPaymentIpcClaimOptions", body),
      decision.scope.contractId,
    );

    assert.equal(result.status, "ready");
    assert.deepEqual(result.items[0].acceptedQuantityRef, {
      recordId: quantity.ref.recordId,
      businessVersion: quantity.ref.businessVersion,
    });
    assert.deepEqual(result.items[0].gradeDecisionRef, {
      recordId: decision.ref.recordId,
      businessVersion: decision.ref.businessVersion,
    });
    assert.deepEqual(result.items[0].inspectionRef, {
      recordId: decision.irRef.recordId,
      businessVersion: decision.irRef.businessVersion,
    });
    assert.deepEqual(
      result.items[0].evidenceFileVersionIds,
      decision.evidenceRefs.map((item) => item.fileVersionId),
    );
    assert.equal(result.items[0].grade, decision.grade);
    assert.equal(result.items[0].workItemCode, quantity.workItemRef);
    assert.equal(result.items[0].acceptedQuantity, String(quantity.verifiedQuantity));
    assert.equal(result.items[0].unit, quantity.unit);

    const invalidEvidence = structuredClone(body);
    invalidEvidence.items[0].evidenceFileVersionIds = ["not-a-uuid"];
    const malformedEvidenceResult = await loadPaymentIpcClaimOptions(
      "synthetic-session",
      adapter("requestPaymentIpcClaimOptions", invalidEvidence),
      decision.scope.contractId,
    );
    assert.deepEqual(malformedEvidenceResult, { status: "unavailable" });

    const inconsistentConditions = structuredClone(body);
    inconsistentConditions.items[0].conditions = [
      {
        description: "Fixture-inconsistent Grade A condition",
        responsibleCompanyId: "00000000-0000-4000-8000-000000000096",
        status: "open",
      },
    ];
    const inconsistentConditionsResult = await loadPaymentIpcClaimOptions(
      "synthetic-session",
      adapter("requestPaymentIpcClaimOptions", inconsistentConditions),
      decision.scope.contractId,
    );
    assert.deepEqual(inconsistentConditionsResult, { status: "unavailable" });
  });
});
