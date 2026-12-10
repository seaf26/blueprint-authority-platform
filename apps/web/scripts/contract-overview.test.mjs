import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  contractGates,
  contractPhase,
  contractSignatures,
  handoverSignatures,
  passedGates,
} from "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/contract-overview.mjs";

const root = new URL("../src/", import.meta.url);
const source = (path) => readFile(new URL(path, root), "utf8");
const contract = (state, siteActivation = "Locked", programmeStatus = "PendingApproval") => ({ state, siteActivation, programmeStatus });

test("a draft contract waits on signatures and the handover has not started", () => {
  const gates = contractGates(contract("Draft"), { state: "Draft" });
  assert.deepEqual(gates, { signedContract: "current", siteHandover: "upcoming", baselineProgramme: "current" });
  assert.equal(contractPhase(gates), "signing");
  assert.deepEqual(passedGates(gates), { passed: 0, known: 2 });
});

test("a signed contract waits on the handover until all three sign", () => {
  const gates = contractGates(contract("Active"), null);
  assert.equal(gates.signedContract, "complete");
  assert.equal(gates.siteHandover, "current");
  assert.equal(contractPhase(gates), "handover");
});

test("the site opens on the handover alone; a pending programme is only a warning", () => {
  let gates = contractGates(contract("Active", "Available"), { state: "Active" });
  assert.equal(gates.siteHandover, "complete");
  assert.equal(gates.baselineProgramme, "current");
  assert.equal(contractPhase(gates), "siteOpen");
  assert.deepEqual(passedGates(gates), { passed: 2, known: 2 });

  gates = contractGates(contract("Active", "Available", "BaselineLocked"), null);
  assert.equal(gates.baselineProgramme, "complete");
  assert.equal(contractPhase(gates), "siteOpenProgrammeApproved");
});

test("records the viewer cannot read stay unknown instead of guessed", () => {
  const gates = contractGates(null, { state: "Active" });
  assert.equal(gates.signedContract, "complete");
  assert.equal(gates.siteHandover, "unknown");
  assert.equal(gates.baselineProgramme, "unknown");
  assert.equal(contractPhase(gates), null);
  assert.deepEqual(passedGates(gates), { passed: 1, known: 1 });
  assert.ok(Object.values(contractGates(null, null)).every((state) => state === "unknown"));
});

test("only signatures on the current content count; handover signatures are counted per role", () => {
  const signatures = contractSignatures({
    signatures: [
      { role: "owner-ceo", matches_current_content: false, confirmed_at: "2026-12-01T10:00:00Z" },
      { role: "contractor-director", matches_current_content: true, confirmed_at: "2026-12-03T10:00:00Z" },
    ],
  });
  assert.deepEqual(signatures, { "owner-ceo": null, "contractor-director": "2026-12-03T10:00:00Z" });

  const handover = handoverSignatures({
    signatures: [
      { roleId: "execution-resident-engineer", recordedAt: "2026-12-03T11:47:00Z" },
      { roleId: "contractor-site-manager", recordedAt: "2026-12-03T11:50:00Z" },
    ],
  });
  assert.equal(handover.signed, 2);
  assert.equal(handover.total, 3);
  assert.equal(handover.byRole["owner-project-manager"], null);
});

test("the contract overview page is the first contract entry and copies only what the app records", async () => {
  const [page, sidebar, projectPage, locales] = await Promise.all([
    source("app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/page.tsx"),
    source("navigation/sidebar/project-route.ts"),
    source("app/(main)/dashboard/projects/[projectId]/page.tsx"),
    source("lib/i18n/dashboard-locale.ts"),
  ]);
  for (const marker of ["<WorkspaceHeader", "<StatCards", "<GateCard", "<TermsCard", "<AppointmentsCard"]) {
    assert.ok(page.includes(marker), `${marker} is rendered`);
  }
  assert.match(page, /contractSiteHandover\(handle, contractId\)/);
  assert.match(page, /\$\{contractPath\}\/draft/);
  assert.match(page, /\$\{contractPath\}\/execution-appointments/);
  assert.doesNotMatch(page, /Separation of Duties|Bank Guarantee|Performance Bond|Possession Certificate/);
  // Owner pick 9 Dec 2026: contract pages are listed in the project route, overview first.
  assert.match(sidebar, /\{ id: "contract-overview", title: copy\.contractOverview, url: contract \},\n\s+\{ id: "contract-draft"/);
  assert.match(projectPage, /contracts\/\$\{encodeURIComponent\(contract\.id\)\}`\}\n\s+dir="auto"/);
  assert.match(locales, /title: "Contract and mobilisation"/);
  assert.match(locales, /title: "العقد والتجهيز للموقع"/);
  assert.match(locales, /A pending baseline programme is a warning only; it does not block the site\./);
});
