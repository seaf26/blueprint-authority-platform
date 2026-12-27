import { formFromRules, rulesFromForm } from "../src/lib/payment-rules-form.mjs";
import assert from "node:assert/strict";
import test from "node:test";

// Round examples, not tax rates.
const rules = {
  advance_basis_points: 1000,
  recovery_basis_points: 1250,
  retention_limit_basis_points: 500,
  completion_release_basis_points: 5000,
  vat: { basis_points: 1000, after_recovery: true, after_retention: false },
  deductions: [{ name_en: "Example", name_ar: "مثال", basis_points: 115, base: "net" }],
};

test("saved rules open in the form and save back unchanged", () => {
  assert.deepEqual(rulesFromForm(formFromRules(rules), 1000), { ok: true, rules });
  const none = { ...rules, retention_limit_basis_points: null, vat: null, deductions: [] };
  assert.deepEqual(rulesFromForm(formFromRules(none), 1000), { ok: true, rules: none });
});

test("an empty form fills in nothing and asks for each answer in turn", () => {
  let form = formFromRules(null);
  assert.ok(Object.values(form).every((value) => value === "" || value.length === 0));
  const steps = [
    ["advance", { advance: "10" }],
    ["recovery", { recovery: "10" }],
    ["release", { release: "50" }],
    ["vat", { hasVat: "yes" }],
    ["vatRate", { vatRate: "10" }],
    ["vatBase", { afterRecovery: "before" }],
    ["vatBase", { afterRetention: "after" }],
  ];
  for (const [reason, answer] of steps) {
    assert.deepEqual(rulesFromForm(form, 1000), { ok: false, reason });
    form = { ...form, ...answer };
  }
  assert.equal(rulesFromForm(form, 1000).ok, true);
});

test("wrong answers are refused, never read as zero or as no limit", () => {
  const form = formFromRules(rules);
  const reason = (patch) => rulesFromForm({ ...form, ...patch }, 1000).reason;
  assert.equal(reason({ limit: "abc" }), "limit");
  assert.equal(reason({ recovery: "0" }), "recovery");
  assert.equal(reason({ vatRate: "0" }), "vatRate");
  assert.equal(reason({ deductions: [{ nameEn: "Example", nameAr: "", rate: "1", base: "work" }] }), "deduction");
  assert.equal(reason({ deductions: [{ nameEn: "Example", nameAr: "مثال", rate: "1", base: "" }] }), "deduction");
  const deduction = (rate) => ({ deductions: [{ nameEn: "Example", nameAr: "مثال", rate, base: "work" }] });
  assert.equal(reason(deduction("77.51")), "exceed");
  assert.equal(rulesFromForm({ ...form, ...deduction("77.50") }, 1000).ok, true);
});

test("without an advance there is nothing to recover", () => {
  const result = rulesFromForm({ ...formFromRules(rules), advance: "0", recovery: "10" }, 1000);
  assert.equal(result.rules.recovery_basis_points, 0);
});
