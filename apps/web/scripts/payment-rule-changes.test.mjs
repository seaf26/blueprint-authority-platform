import {
  advanceMode,
  answerSteps,
  figureMinor,
  figuresFromForm,
  formFromFigures,
  markChanges,
  rulesNotice,
} from "../src/lib/payment-rule-changes.mjs";
import { rulesFromForm } from "../src/lib/payment-rules-form.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const typed = { work: "12,000,000", advance: "paid", paid: "4,000,000", recovered: "1,200,000", held: "1,200,000" };
const figures = {
  work_minor: 1_200_000_000,
  advance_paid_minor: 400_000_000,
  advance_recovered_minor: 120_000_000,
  retention_held_minor: 120_000_000,
};
const first = { rules_version: 0, advance_fixed: false, rules: null, so_far: null };

test("starting figures: zero is an answer, an empty field is not", () => {
  assert.equal(figureMinor("0", "EGP"), 0);
  assert.equal(figureMinor("٠", "EGP"), 0);
  assert.equal(figureMinor("٥٠٠٫٥", "EGP"), 50_050);
  assert.equal(figureMinor("", "EGP"), null);
  assert.equal(figureMinor("-5", "EGP"), null);
  assert.deepEqual(figuresFromForm(typed, "EGP"), { ok: true, figures });
  assert.deepEqual(figuresFromForm(formFromFigures(figures, null, "EGP"), "EGP"), { ok: true, figures });
});

test("the first starting figure that is missing or cannot be right is named", () => {
  const reason = (patch) => figuresFromForm({ ...typed, ...patch }, "EGP").reason;
  assert.equal(reason({ work: "" }), "work");
  assert.equal(reason({ advance: "" }), "advanceAnswer");
  assert.equal(reason({ paid: "0" }), "paid");
  assert.equal(reason({ recovered: "" }), "recovered");
  assert.equal(reason({ recovered: "4,000,001" }), "recoveredMore");
  assert.equal(reason({ held: "" }), "held");
  assert.equal(reason({ held: "10,800,001" }), "moreThanWork");
  assert.equal(formFromFigures(null, null, "EGP").advance, "", "the advance question starts unanswered");
});

test("an advance already paid is never asked about as a percentage again", () => {
  assert.equal(advanceMode(first, { ...typed, advance: "" }, "EGP"), "percent");
  assert.equal(advanceMode(first, { ...typed, advance: "app" }, "EGP"), "percent");
  assert.equal(advanceMode(first, { ...typed, advance: "none" }, "EGP"), "none");
  assert.equal(advanceMode(first, typed, "EGP"), "recovering");
  assert.equal(advanceMode(first, { ...typed, recovered: typed.paid }, "EGP"), "none");
  const later = (advance, paid, recovered) => ({
    rules_version: 1,
    advance_fixed: true,
    rules: { advance_basis_points: advance },
    so_far: { advance_paid_minor: paid, advance_recovered_minor: recovered },
  });
  assert.equal(advanceMode(later(1000, 5, 1), typed, "EGP"), "fixed");
  assert.equal(advanceMode(later(0, 5, 1), typed, "EGP"), "recovering");
  assert.equal(advanceMode(later(0, 5, 5), typed, "EGP"), "none");
  assert.equal(advanceMode({ ...later(1000, 0, 0), advance_fixed: false }, typed, "EGP"), "percent");
});

test("the rules follow how the advance is asked about", () => {
  const form = {
    advance: "10",
    recovery: "12.5",
    limit: "",
    release: "50",
    hasVat: "no",
    vatRate: "",
    afterRecovery: "",
    afterRetention: "",
    deductions: [],
  };
  const points = (mode, patch = {}) => {
    const answer = rulesFromForm({ ...form, ...patch }, 1000, mode);
    return answer.ok ? [answer.rules.advance_basis_points, answer.rules.recovery_basis_points] : answer.reason;
  };
  assert.deepEqual(points("percent"), [1000, 1250]);
  assert.deepEqual(points("recovering"), [0, 1250]);
  assert.equal(points("recovering", { recovery: "" }), "recovery");
  assert.deepEqual(points("none"), [0, 0]);
});

test("the steps say who has answered and whose turn it is", () => {
  const states = (status, answers) => answerSteps({ status, answers }).map((step) => step.state);
  const ceo = { role: "owner-ceo", answer: "confirmed" };
  assert.deepEqual(states("waiting-owner", []), ["now", "next"]);
  assert.deepEqual(states("waiting-contractor", [ceo]), ["done", "now"]);
  assert.deepEqual(states("refused", [ceo, { role: "contractor-director", answer: "refused" }]), ["done", "stopped"]);
  assert.deepEqual(states("outdated", [ceo]), ["done", "next"]);
  assert.deepEqual(states("in-force", [ceo, { role: "contractor-director", answer: "confirmed" }]), ["done", "done"]);
});

test("the Payments page speaks up only when something is open", () => {
  const state = { sees_rules: true, contract_active: true, has_payment_rules: true, proposal: null };
  assert.equal(rulesNotice(state), null);
  assert.equal(rulesNotice({ ...state, has_payment_rules: false }), null);
  assert.equal(rulesNotice({ ...state, has_payment_rules: false, can_prepare: true }), "prepare");
  assert.equal(rulesNotice({ ...state, proposal: { status: "waiting-owner" } }), "waiting");
  assert.equal(rulesNotice({ ...state, proposal: { status: "waiting-owner" }, can_answer: true }), "your-turn");
  assert.equal(rulesNotice({ ...state, proposal: { status: "in-force" } }), null);
  assert.equal(rulesNotice({ ...state, sees_rules: false }), null);
});

test("each step is sent with the exact rules that were shown", () => {
  const base = "app/api/contracts/[contractId]/payment-rules";
  assert.match(read(`${base}/route.ts`), /payment-rules\/commands:prepare/);
  const step = read(`${base}/[proposalId]/[step]/route.ts`);
  assert.match(step, /proposals\/\$\{proposalId\}\/commands:\$\{step\}/);
  assert.match(step, /\["confirm", "refuse", "withdraw"\]/);
  const forms = read(
    "app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/rules/rule-change-forms.tsx",
  );
  assert.match(forms, /content_digest: proposal\.content_digest/);
  assert.match(forms, /expected_rules_version: state\.rules_version/);
});

test("English and Arabic say the same things", () => {
  const source = read("lib/i18n/payment-rule-change-copy.ts");
  const keys = (block) => [...block.matchAll(/^ {4,6}"?([\w-]+)"?:/gm)].map((match) => match[1]);
  const at = source.indexOf("\n  ar: {");
  const [english, arabic] = [source.slice(source.indexOf("\n  en: {"), at), source.slice(at)];
  assert.ok(keys(english).length > 80);
  assert.deepEqual(keys(arabic), keys(english));
});

test("a proposed change says what each rule was, what is new and what is gone", () => {
  const before = [
    ["VAT", "10%"],
    ["Timing", "After"],
    ["Stamp", "1%"],
    ["Stamp", "2%"],
    ["Limit", "5%"],
  ];
  assert.deepEqual(
    markChanges(
      [
        ["VAT", "14%"],
        ["Timing", "After"],
        ["Stamp", "2%"],
        ["Fund", "1%"],
        ["Limit", "5%"],
      ],
      before,
    ),
    {
      rows: [
        { label: "VAT", value: "14%", was: "10%" },
        { label: "Timing", value: "After" },
        { label: "Stamp", value: "2%" },
        { label: "Fund", value: "1%", was: null },
        { label: "Limit", value: "5%" },
      ],
      removed: [["Stamp", "1%"]],
    },
  );
  // Dropping VAT says it once, not once more for its timing.
  assert.deepEqual(
    markChanges(
      [["VAT", "None"]],
      [
        ["VAT", "10%"],
        ["Timing", "After"],
      ],
      ["Timing"],
    ),
    {
      rows: [{ label: "VAT", value: "None", was: "10%" }],
      removed: [],
    },
  );
  // First rules ever: nothing to compare with, so nothing is marked.
  assert.deepEqual(markChanges([["VAT", "14%"]], null), { rows: [{ label: "VAT", value: "14%" }], removed: [] });
});
