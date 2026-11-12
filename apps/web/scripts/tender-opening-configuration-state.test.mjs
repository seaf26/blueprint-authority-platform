import assert from "node:assert/strict";
import test from "node:test";

import { tenderOpeningConfigurationFingerprint } from "../src/lib/tender-opening-configuration-state.mjs";

const saved = {
  memberAccountIds: ["chair", "member"],
  chairAccountId: "chair",
  openingAt: "2029-02-01T08:00",
  requiredAttendance: 2,
};

test("committee member ordering does not make a saved configuration appear dirty", () => {
  assert.equal(
    tenderOpeningConfigurationFingerprint({ ...saved, memberAccountIds: ["member", "chair"] }),
    tenderOpeningConfigurationFingerprint(saved),
  );
});

test("equivalent numeric attendance values share a fingerprint", () => {
  assert.equal(
    tenderOpeningConfigurationFingerprint({ ...saved, requiredAttendance: "02" }),
    tenderOpeningConfigurationFingerprint(saved),
  );
});

test("restoring the saved committee configuration restores its original fingerprint", () => {
  const savedFingerprint = tenderOpeningConfigurationFingerprint(saved);
  const changedFingerprint = tenderOpeningConfigurationFingerprint({ ...saved, chairAccountId: "member" });
  const restoredFingerprint = tenderOpeningConfigurationFingerprint({ ...saved, chairAccountId: "chair" });

  assert.notEqual(changedFingerprint, savedFingerprint);
  assert.equal(restoredFingerprint, savedFingerprint);
});
