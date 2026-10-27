import { buildHandoverRevisionPayload } from "../src/lib/contract-handover-revision.mjs";
import assert from "node:assert/strict";
import test from "node:test";

test("builds a revision command pinned to the displayed contract and handover versions", () => {
  const result = buildHandoverRevisionPayload({
    contractRecordVersion: 7,
    contractBusinessVersion: 3,
    handoverVersion: 4,
    inspectionDate: "2029-03-04",
    effectiveDate: "2029-03-05",
    siteConditions: "Revised access route inspected",
    constraints: "Permit required at north gate",
    observations: "Additional utility marked",
  });

  assert.deepEqual(result, {
    status: "ready",
    payload: {
      expectedContractRecordVersion: 7,
      contractBusinessVersion: 3,
      expectedHandoverVersion: 4,
      inspectionDate: "2029-03-04",
      effectiveDate: "2029-03-05",
      siteConditions: "Revised access route inspected",
      constraints: "Permit required at north gate",
      observations: "Additional utility marked",
    },
  });
});

test("rejects an incomplete or backwards-dated handover revision before it can use an idempotency key", () => {
  assert.deepEqual(
    buildHandoverRevisionPayload({
      contractRecordVersion: 7,
      contractBusinessVersion: 3,
      handoverVersion: 4,
      inspectionDate: "2029-03-06",
      effectiveDate: "2029-03-05",
      siteConditions: "",
      constraints: "Permit required at north gate",
      observations: "Additional utility marked",
    }),
    { status: "invalid" },
  );
});
