import {
  daysInReview,
  filterTransmittals,
  parseTransmittalRecord,
  parseTransmittalRegister,
  transmittalCounts,
  transmittalFilters,
  transmittalRecordHref,
  transmittalRegisterHref,
} from "../src/app/(main)/dashboard/projects/[projectId]/design/transmittals/transmittal-register.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const DIR = new URL("../src/app/(main)/dashboard/projects/[projectId]/design/transmittals/", import.meta.url);
const P = "11111111-1111-4111-8111-111111111111";
const T = "22222222-2222-4222-8222-222222222222";
const R = "33333333-3333-4333-8333-333333333333";
const D = "44444444-4444-4444-8444-444444444444";

const item = (extra = {}) => ({
  transmittalId: T,
  issueNumber: "BA-TR-0001",
  stage: "under-review",
  consultantLabel: "Delta Design",
  recipientLabel: "Nile Developments",
  disciplines: ["structural"],
  drawingCount: 1,
  hiddenDrawingCount: 0,
  decidedDrawingCount: 0,
  sentAt: "2026-12-03T10:00:00.000000Z",
  receivedAt: "2026-12-03T14:00:00.000000Z",
  reviewDueAt: null,
  overdue: false,
  ...extra,
});

test("the register is used only when every row has the documented shape", () => {
  const good = { projectId: P, viewerSide: "owner", items: [item()], truncated: false };
  assert.equal(parseTransmittalRegister(good).items[0].issueNumber, "BA-TR-0001");
  assert.equal(parseTransmittalRegister({ ...good, viewerSide: "contractor" }), null);
  assert.equal(parseTransmittalRegister({ ...good, items: [item({ stage: "responded" })] }), null);
  assert.equal(parseTransmittalRegister({ ...good, items: [item({ disciplines: ["electrical"] })] }), null);
  assert.equal(parseTransmittalRegister({ ...good, items: [item({ drawingCount: 0 })] }), null);
});

test("a record needs its bundle, people and reviewers in the documented shape", () => {
  const transmittal = {
    ...item({ stage: "decided", decidedDrawingCount: 1 }),
    createdAt: "2026-12-03T09:00:00.000000Z",
    createdByLabel: "Delta Site Engineer",
    issuedByLabel: "Delta Site Engineer",
    receivedByLabel: "Nile Member",
    hasCoverLetter: true,
    documents: [
      {
        revisionId: R,
        drawingId: D,
        drawingNumber: "S-101",
        title: "Slab",
        discipline: "structural",
        revisionCode: "P02",
        currentStatus: "approved",
      },
    ],
    reviewers: [{ label: "Nile Evaluator", assignedAt: "2026-12-03T14:00:00.000000Z" }],
  };
  const read = parseTransmittalRecord({ projectId: P, viewerSide: "owner", transmittal });
  assert.equal(read.transmittal.documents[0].drawingNumber, "S-101");
  assert.equal(read.transmittal.reviewers[0].label, "Nile Evaluator");
  assert.equal(
    parseTransmittalRecord({ projectId: P, viewerSide: "owner", transmittal: { ...transmittal, reviewers: [{}] } }),
    null,
  );
  assert.equal(
    parseTransmittalRecord({
      projectId: P,
      viewerSide: "owner",
      transmittal: { ...transmittal, documents: [{ ...transmittal.documents[0], drawingId: "S-101" }] },
    }),
    null,
  );
});

test("filters come from the address, unknown values mean all, and counts include overdue", () => {
  assert.deepEqual(transmittalFilters({ stage: "decided", discipline: "mep" }), {
    stage: "decided",
    discipline: "mep",
  });
  assert.deepEqual(transmittalFilters({ stage: "responded", discipline: ["mep"] }), { stage: null, discipline: null });
  const rows = parseTransmittalRegister({
    projectId: P,
    viewerSide: "consultant",
    truncated: false,
    items: [
      item(),
      item({
        transmittalId: R,
        stage: "draft",
        issueNumber: null,
        disciplines: ["mep"],
        sentAt: null,
        receivedAt: null,
      }),
      item({ transmittalId: D, overdue: true, reviewDueAt: "2026-12-04T14:00:00.000000Z" }),
    ],
  }).items;
  assert.equal(filterTransmittals(rows, { stage: "draft", discipline: null }).length, 1);
  assert.equal(filterTransmittals(rows, { stage: null, discipline: "structural" }).length, 2);
  assert.deepEqual(transmittalCounts(rows), {
    draft: 1,
    "awaiting-receipt": 0,
    "under-review": 2,
    decided: 0,
    overdue: 1,
  });
  assert.equal(
    transmittalRegisterHref(P, { stage: "decided", discipline: null }),
    `/dashboard/projects/${P}/design/transmittals?stage=decided`,
  );
  assert.equal(transmittalRecordHref(P, T), `/dashboard/projects/${P}/design/transmittals/${T}`);
});

test("days in review count from the owner's receipt and only while the review is open", () => {
  const received = Date.parse("2026-12-03T14:00:00Z");
  const [open] = parseTransmittalRegister({
    projectId: P,
    viewerSide: "owner",
    truncated: false,
    items: [item()],
  }).items;
  assert.equal(daysInReview(open, received + 3.5 * 86_400_000), 3);
  assert.equal(daysInReview({ ...open, stage: "decided" }, received + 9 * 86_400_000), null);
  assert.equal(daysInReview({ ...open, stage: "awaiting-receipt", receivedAt: null }, received), null);
});

test("the pages read the real API, stay read-only and invent no Stitch extras", async () => {
  const [list, record] = await Promise.all([
    readFile(new URL("page.tsx", DIR), "utf8"),
    readFile(new URL("[transmittalId]/page.tsx", DIR), "utf8"),
  ]);
  assert.match(
    list,
    /onboardingSessionRequest\(handle, "GET", `\/api\/v1\/projects\/\$\{projectId\}\/design\/transmittals`\)/,
  );
  assert.match(
    record,
    /onboardingSessionRequest\(handle, "GET", `\/api\/v1\/projects\/\$\{projectId\}\/design\/transmittals\/\$\{transmittalId\}`\)/,
  );
  assert.match(list, /viewerSide === "consultant" \|\| stage !== "draft"/, "owners are not offered a Draft filter");
  assert.match(record, /viewerSide === "consultant" \? \(\s*<p[^>]*>\{record\.reviewersOwnerOnly\}/);
  // Stitch shows uploads, download-all, encryption tiles, average turnaround and "Acknowledge & Sign"; the app has none of them here.
  assert.doesNotMatch(
    list + record,
    /type="file"|Download All|Encrypted|AVG TURNAROUND|Acknowledge|method: "POST"|dangerouslySetInnerHTML/i,
  );
});

test("the drawing register links to the transmittal register in English and Arabic", async () => {
  const [design, copy] = await Promise.all([
    readFile(new URL("../page.tsx", DIR), "utf8"),
    readFile(new URL("../src/lib/i18n/dashboard-locale.ts", import.meta.url), "utf8"),
  ]);
  // Owner pick 9 Dec 2026: the transmittal register is a Design tab.
  const tabs = await readFile(new URL("../src/app/(main)/dashboard/projects/[projectId]/design/layout.tsx", import.meta.url), "utf8");
  assert.match(tabs, /label: copy\.designTransmittals, href: `\$\{base\}\/transmittals`/);
  for (const text of ['openTransmittals: "Transmittals"', 'openTransmittals: "الإحالات"', 'title: "الإحالات"']) {
    assert.ok(copy.includes(text), text);
  }
});
