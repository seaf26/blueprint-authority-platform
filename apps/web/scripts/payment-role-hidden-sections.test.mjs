import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const dir = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/", import.meta.url);
const source = (name) => readFile(new URL(`${name}.tsx`, dir), "utf8");

test("payment sections an account cannot use render nothing instead of an 'unavailable' line", async () => {
  for (const name of ["contractor-ipc-claim-history", "owner-ipc-dispute-history", "payment-ipc-status-history", "qs-ipc-decision-history", "re-ipc-certification-history"]) {
    const page = await source(name);
    assert.match(page, /if \(state === "hidden"\) return null;/, name);
    assert.doesNotMatch(page, /state === "hidden"\) return <p[^>]*>\{copy\.inaccessible\}/, name);
  }
  // Queues with actions still explain an access change that happens during an action.
  for (const name of ["contractor-ipc-claims", "owner-ipc-instruction-queue", "qs-ipc-certification-queue", "re-ipc-certification-queue"]) {
    const page = await source(name);
    assert.match(page, /if \(state === "hidden"\) return message \? <p[^>]*role="status">\{message\}<\/p> : null;/, name);
  }
  const reDisputes = await source("re-ipc-owner-dispute-queue");
  assert.match(reDisputes, /if \(state === "denied"\) return message \? <p[^>]*>\{message\}<\/p> : null;/);
  assert.match(reDisputes, /setState\("denied"\);\s*setMessage\(copy\.denied\);/);
});

test("genuine load failures stay visible", async () => {
  for (const name of ["contractor-ipc-claim-history", "qs-ipc-certification-queue", "re-ipc-certification-queue", "owner-ipc-instruction-queue"]) {
    assert.match(await source(name), /state === "unavailable"/, name);
  }
});
