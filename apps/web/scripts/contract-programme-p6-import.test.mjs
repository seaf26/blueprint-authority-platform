import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { decodeP6Bytes, detectP6Format, P6FormatError, parseP6Programme } from "../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/programme-p6.ts";

const fixture = (name) => new URL(`./fixtures/p6/${name}`, import.meta.url);
const load = async (name) => decodeP6Bytes(new Uint8Array(await readFile(fixture(name))));
const workspace = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/programme-workspace.tsx", import.meta.url);
const copy = new URL("../src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/programme/programme-copy.ts", import.meta.url);

function assertValidCandidates(activities) {
  const ids = new Set(activities.map((activity) => activity.activity_id));
  assert.equal(ids.size, activities.length, "activity ids are unique");
  for (const activity of activities) {
    assert.match(activity.planned_start, /^\d{4}-\d{2}-\d{2}$/, `${activity.activity_id} start`);
    assert.match(activity.planned_end, /^\d{4}-\d{2}-\d{2}$/, `${activity.activity_id} end`);
    assert.ok(activity.planned_end >= activity.planned_start, `${activity.activity_id} end after start`);
    assert.ok(activity.discipline.length > 0 && activity.discipline.length <= 120);
    assert.ok(activity.duration_days === null || (Number.isSafeInteger(activity.duration_days) && activity.duration_days >= 1));
    for (const predecessor of activity.predecessors) assert.ok(ids.has(predecessor) && predecessor !== activity.activity_id, `${activity.activity_id} -> ${predecessor}`);
    assert.deepEqual(activity.cash_flow, []);
  }
}

test("practice villa XER imports every activity with links, calendar, discipline and critical path", async () => {
  const { activities, summary } = parseP6Programme("practice-villa.xer", await load("practice-villa.xer"));
  assert.equal(summary.format, "xer");
  assert.equal(summary.projectName, "VILLA-NC-01");
  assert.equal(activities.length, 30);
  assert.equal(summary.milestoneCount, 3);
  assertValidCandidates(activities);
  const handover = activities.find((activity) => activity.activity_id === "A1000");
  assert.equal(handover.milestone_ref, "تسليم الموقع (Site handover)");
  assert.equal(handover.duration_days, null);
  assert.equal(handover.planned_start, "2027-01-02");
  const footings = activities.find((activity) => activity.activity_id === "A1050");
  assert.equal(footings.discipline, "Structural");
  assert.equal(footings.duration_days, 10);
  assert.equal(footings.calendar_ref, "Egypt 6-day (Sat-Thu)");
  assert.deepEqual(footings.predecessors, ["A1040"]);
  assert.deepEqual(footings.resources, ["Concrete crew", "Tower crane"]);
  assert.equal(footings.critical_path, true);
  assert.equal(activities.find((activity) => activity.activity_id === "A1190").critical_path, false);
  assert.equal(summary.relationshipCount, 35);
  assert.ok(summary.simplifiedRelationshipCount > 0, "lags and start-to-start links are reported");
  assert.deepEqual(summary.openStartIds, []);
  assert.deepEqual(summary.openEndIds, []);
  assert.deepEqual(summary.negativeFloatIds, []);
  assert.deepEqual(summary.missingDateIds, []);
});

test("P6 XML of the same villa produces the same activities as the XER", async () => {
  const fromXer = parseP6Programme("practice-villa.xer", await load("practice-villa.xer"));
  const fromXml = parseP6Programme("practice-villa.xml", await load("practice-villa.xml"));
  assert.equal(fromXml.summary.format, "xml");
  assert.deepEqual(fromXml.activities, fromXer.activities);
  assert.equal(fromXml.summary.relationshipCount, fromXer.summary.relationshipCount);
});

test("practice tower flags the open end, the external link and negative float", async () => {
  const { activities, summary } = parseP6Programme("practice-tower.xer", await load("practice-tower.xer"));
  assert.equal(activities.length, 496);
  assertValidCandidates(activities);
  assert.deepEqual(summary.openEndIds, ["R0050"]);
  assert.equal(summary.externalRelationshipCount, 1);
  assert.ok(summary.negativeFloatIds.includes("H0030"));
  assert.ok(summary.criticalCount > 0);
});

test("unreadable or unsupported files are refused with a clear reason", async () => {
  assert.throws(() => parseP6Programme("notes.xml", "<root/>"), (error) => error instanceof P6FormatError && error.code === "unrecognized");
  assert.throws(() => parseP6Programme("plan.xer", "hello"), (error) => error instanceof P6FormatError && error.code === "unrecognized");
  assert.throws(() => parseP6Programme("empty.xer", "ERMHDR\t19.12\r\n%E\r\n"), (error) => error instanceof P6FormatError && error.code === "no-project");
  const two = "ERMHDR\t19.12\n%T\tPROJECT\n%F\tproj_id\tproj_short_name\n%R\t1\tA\n%R\t2\tB\n%E\n";
  assert.throws(() => parseP6Programme("two.xer", two), (error) => error instanceof P6FormatError && error.code === "multiple-projects");
  assert.equal(detectP6Format(`${String.fromCharCode(0xfeff)}ERMHDR	20.12`), "xer");
});

test("older non-UTF-8 exports with Arabic text decode as Windows-1256", () => {
  // "تسليم" in Windows-1256
  assert.equal(decodeP6Bytes(new Uint8Array([0xca, 0xd3, 0xe1, 0xed, 0xe3])), "تسليم");
});

test("older Western-European exports decode as Windows-1252, not Arabic", () => {
  // "Müller Straße" in Windows-1252: isolated accented letters between ASCII letters
  assert.equal(decodeP6Bytes(new Uint8Array([0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72, 0x20, 0x53, 0x74, 0x72, 0x61, 0xdf, 0x65])), "Müller Straße");
});

test("links to skipped level-of-effort activities are reported as such, not as links to other projects", () => {
  const xer = [
    "ERMHDR\t20.12", "%T\tPROJECT", "%F\tproj_id\tproj_short_name", "%R\t1\tLOE-TEST",
    "%T\tTASK", "%F\ttask_id\tproj_id\ttask_code\ttask_type\ttarget_drtn_hr_cnt\ttotal_float_hr_cnt\ttarget_start_date\ttarget_end_date",
    "%R\t10\t1\tA\tTT_Task\t8\t0\t2027-01-02 08:00\t2027-01-02 17:00",
    "%R\t11\t1\tB\tTT_Task\t8\t0\t2027-01-03 08:00\t2027-01-03 17:00",
    "%R\t12\t1\tL\tTT_LOE\t16\t0\t2027-01-02 08:00\t2027-01-03 17:00",
    "%T\tTASKPRED", "%F\ttask_id\tpred_task_id\tpred_type\tlag_hr_cnt",
    "%R\t11\t10\tPR_FS\t0", "%R\t12\t10\tPR_SS\t0", "%R\t11\t12\tPR_FF\t0", "%R\t11\t999\tPR_FS\t0", "%E",
  ].join("\r\n");
  const { activities, summary } = parseP6Programme("loe.xer", xer);
  assert.deepEqual(activities.map((activity) => activity.activity_id), ["A", "B"]);
  assert.equal(summary.relationshipCount, 1);
  assert.equal(summary.skippedSummaryCount, 1);
  assert.equal(summary.summaryRelationshipCount, 2);
  assert.equal(summary.externalRelationshipCount, 1);
});

test("programme page offers P6 files next to CSV with English and Arabic copy", async () => {
  const [workspaceSource, copySource] = await Promise.all([readFile(workspace, "utf8"), readFile(copy, "utf8")]);
  assert.match(workspaceSource, /accept="\.csv,text\/csv,\.xer,\.xml"/);
  assert.match(workspaceSource, /parseP6Programme\(sourceFile\.name, decodeP6Bytes/);
  assert.match(workspaceSource, /validateProgrammeActivities\(p6\.activities\)/);
  for (const key of ["p6Imported", "p6Unrecognized", "p6MultipleProjects", "p6OpenEnds", "p6NegativeFloat", "p6SimplifiedLinks"]) {
    assert.equal(copySource.match(new RegExp(`${key}: "`, "g"))?.length, 2, `${key} has EN and AR text`);
  }
});
