import {
  parseTeamWorkload,
  waitingDays,
} from "../src/app/(main)/dashboard/projects/[projectId]/design/workload/team-workload.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const project = "73000000-0000-4000-8000-000000000001";
const person = (overrides = {}) => ({
  person_id: "63000000-0000-4000-8000-000000000001",
  name: "Delta Engineer",
  roles: ["consultant-discipline-engineer"],
  comments_to_answer: 3,
  major_comments_to_answer: 2,
  comments_to_close: 0,
  reviews_waiting: 1,
  open_items: 4,
  oldest_waiting_since: "2026-12-01T09:00:00.000000Z",
  leads: ["structural"],
  disciplines: ["architectural", "structural"],
  ...overrides,
});
const answer = (people = [person()], overrides = {}) => ({
  project_id: project,
  disciplines: ["architectural", "structural", "mep", "low-current", "civil"],
  people,
  totals: {
    people: people.length,
    comments_to_answer: people.reduce((sum, p) => sum + p.comments_to_answer, 0),
    comments_to_close: people.reduce((sum, p) => sum + p.comments_to_close, 0),
    reviews_waiting: people.reduce((sum, p) => sum + p.reviews_waiting, 0),
  },
  ...overrides,
});

test("the workload answer is kept only when it matches the API's promise", () => {
  const idle = person({
    person_id: "63000000-0000-4000-8000-000000000002",
    name: "Delta Director",
    comments_to_answer: 0,
    major_comments_to_answer: 0,
    reviews_waiting: 0,
    open_items: 0,
    oldest_waiting_since: null,
    leads: [],
    disciplines: [],
  });
  const parsed = parseTeamWorkload(answer([person(), idle]), project.toUpperCase());
  assert.equal(parsed.people.length, 2);
  assert.deepEqual(parsed.totals, { people: 2, toAnswer: 3, toClose: 0, reviews: 1 });
  assert.deepEqual(parsed.people[0], {
    id: "63000000-0000-4000-8000-000000000001",
    name: "Delta Engineer",
    roles: ["consultant-discipline-engineer"],
    toAnswer: 3,
    majorToAnswer: 2,
    toClose: 0,
    reviews: 1,
    open: 4,
    oldestSince: "2026-12-01T09:00:00.000000Z",
    leads: ["structural"],
    disciplines: ["architectural", "structural"],
  });
  assert.equal(parsed.people[1].oldestSince, null);
});

test("answers that do not add up, or come from another project, are refused", () => {
  assert.equal(parseTeamWorkload(answer([person({ open_items: 5 })]), project), null);
  assert.equal(parseTeamWorkload(answer([person({ major_comments_to_answer: 4 })]), project), null);
  assert.equal(parseTeamWorkload(answer([person({ oldest_waiting_since: null })]), project), null);
  assert.equal(parseTeamWorkload(answer([person({ leads: ["kitchens"] })]), project), null);
  assert.equal(parseTeamWorkload(answer([person()], { disciplines: [] }), project), null);
  const wrongTotal = answer();
  wrongTotal.totals.reviews_waiting = 9;
  assert.equal(parseTeamWorkload(wrongTotal, project), null);
  assert.equal(parseTeamWorkload(answer(), "73000000-0000-4000-8000-000000000002"), null);
  assert.equal(parseTeamWorkload(null, project), null);
});

test("waiting time is counted in whole days", () => {
  const now = Date.parse("2026-12-06T10:00:00Z");
  assert.equal(waitingDays(null, now), null);
  assert.equal(waitingDays("2026-12-06T09:00:00Z", now), 0);
  assert.equal(waitingDays("2026-12-05T09:00:00Z", now), 1);
  assert.equal(waitingDays("2026-12-01T09:00:00.000000Z", now), 5);
  assert.equal(waitingDays("2026-12-07T09:00:00Z", now), 0);
});

test("the overview links to the workload only for people the API lets in", async () => {
  const page = await readFile(
    new URL("../src/app/(main)/dashboard/projects/[projectId]/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(page, /\/design\/team-workload`\)/);
  assert.match(page, /canSeeWorkload \? \(/);
  const workload = await readFile(
    new URL("../src/app/(main)/dashboard/projects/[projectId]/design/workload/page.tsx", import.meta.url),
    "utf8",
  );
  assert.match(workload, /httpStatus === 403\) return <Unavailable locale=\{locale\} reason="managers"/);
});
