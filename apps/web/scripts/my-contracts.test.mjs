import { parseMyContracts } from "../src/app/(main)/dashboard/_home/my-contracts.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const good = {
  contract_id: "76000000-0000-0000-0000-000000000291",
  project_id: "75000000-0000-0000-0000-000000000291",
  project_label: "Synthetic villa",
  state: "Active",
  site_activation: "Available",
};

test("a well-formed contract row is read", () => {
  assert.deepEqual(parseMyContracts([good]), [
    {
      contractId: good.contract_id,
      projectId: good.project_id,
      projectLabel: "Synthetic villa",
      projectTimeZone: null,
      state: "Active",
      siteActivation: "Available",
    },
  ]);
});

test("rows with a bad id, state or activation are dropped", () => {
  const rows = [
    { ...good, contract_id: "x" },
    { ...good, project_id: 5 },
    { ...good, state: "Closed" },
    { ...good, site_activation: "Maybe" },
    null,
    good,
  ];
  assert.equal(parseMyContracts(rows).length, 1);
});

test("anything that is not a list reads as empty", () => {
  for (const payload of [null, undefined, {}, { data: [good] }, "x"]) assert.deepEqual(parseMyContracts(payload), []);
});

test("a missing label falls back to the start of the project id", () => {
  assert.equal(parseMyContracts([{ ...good, project_label: " " }])[0].projectLabel, "75000000");
});

test("the project's time zone is kept for site staff who cannot read the project itself", () => {
  assert.equal(parseMyContracts([{ ...good, project_timezone: "Africa/Cairo" }])[0].projectTimeZone, "Africa/Cairo");
  assert.equal(parseMyContracts([{ ...good, project_timezone: "" }])[0].projectTimeZone, null);
  assert.equal(parseMyContracts([{ ...good, project_timezone: 3 }])[0].projectTimeZone, null);
});
