import {
  DRAFT_MAX_AGE_MS,
  draftKey,
  expiredDraftKeys,
  filledCount,
  isSensitiveField,
  listDrafts,
  parseDraft,
  sameAsForm,
  serializeDraft,
} from "../src/lib/form-drafts/form-drafts.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const A = "67000000-0000-0000-0000-000000000001";
const B = "67000000-0000-0000-0000-000000000002";
const NOW = Date.UTC(2026, 11, 9, 9, 12);

function stored(account, savedAt, fields, extra = {}) {
  return serializeDraft({
    accountId: account,
    path: "/dashboard/site?contractId=1",
    formKey: "daily",
    title: "Daily report",
    fields,
    total: 4,
    now: savedAt,
    ...extra,
  });
}

test("passwords, codes, card and bank fields and files are never kept", () => {
  for (const field of [
    { type: "password", name: "x" },
    { type: "file", name: "photo" },
    { type: "hidden", name: "csrf" },
    { type: "text", name: "otp" },
    { type: "text", name: "signInCode" },
    { type: "text", name: "code" },
    { type: "text", id: "card-number" },
    { type: "text", name: "iban" },
    { type: "text", name: "bank_account" },
    { type: "text", autocomplete: "one-time-code", name: "x" },
    { type: "text", autocomplete: "cc-number", name: "x" },
  ])
    assert.equal(isSensitiveField(field), true, JSON.stringify(field));
  for (const field of [
    { type: "text", name: "weather" },
    { type: "textarea", name: "workDone" },
    { type: "number", name: "labourCount" },
    { type: "checkbox", name: "rain" },
    { type: "text", name: "boqLineCode" },
  ])
    assert.equal(isSensitiveField(field), false, JSON.stringify(field));
});

test("a draft is read back only by its own account and only within seven days", () => {
  const raw = stored(A, NOW - 1000, [{ k: "weather", v: "Sunny" }]);
  assert.equal(parseDraft(raw, A, NOW)?.fields[0].v, "Sunny");
  assert.equal(parseDraft(raw, B, NOW), null);
  assert.equal(parseDraft(stored(A, NOW - DRAFT_MAX_AGE_MS - 1, [{ k: "w", v: "x" }]), A, NOW), null);
  assert.equal(parseDraft("{not json", A, NOW), null);
  assert.equal(
    parseDraft(JSON.stringify({ v: 1, account: A, path: "/", form: "f", savedAt: NOW, fields: [{ k: 1 }] }), A, NOW),
    null,
  );
});

test("an empty form is not stored", () => {
  assert.equal(
    stored(A, NOW, [
      { k: "a", v: "  " },
      { k: "b", v: false },
    ]),
    null,
  );
  assert.equal(
    filledCount([
      { k: "a", v: "x" },
      { k: "b", v: true },
      { k: "c", v: "" },
    ]),
    2,
  );
});

test("nothing is offered back when the form already shows the draft", () => {
  const fields = [
    { k: "a", v: "x" },
    { k: "b", v: true },
  ];
  assert.equal(
    sameAsForm(fields, [
      { k: "a", v: "x" },
      { k: "b", v: true },
      { k: "c", v: "" },
    ]),
    true,
  );
  assert.equal(
    sameAsForm(fields, [
      { k: "a", v: "" },
      { k: "b", v: true },
    ]),
    false,
  );
});

test("listing returns this account's drafts newest first, and expired ones are removed", () => {
  const entries = [
    [draftKey(A, "/p1", "f"), stored(A, NOW - 5000, [{ k: "a", v: "old" }])],
    [draftKey(A, "/p2", "f"), stored(A, NOW - 100, [{ k: "a", v: "new" }])],
    [draftKey(B, "/p1", "f"), stored(B, NOW, [{ k: "a", v: "theirs" }])],
    [draftKey(A, "/p3", "f"), stored(A, NOW - DRAFT_MAX_AGE_MS - 5, [{ k: "a", v: "stale" }])],
    ["ba-draft:v1:broken", "{"],
    ["other-key", "{}"],
  ];
  const mine = listDrafts(entries, A, NOW);
  assert.deepEqual(
    mine.map((d) => d.fields[0].v),
    ["new", "old"],
  );
  assert.equal(mine[0].filled, 1);
  assert.deepEqual(expiredDraftKeys(entries, NOW), [draftKey(A, "/p3", "f"), "ba-draft:v1:broken"]);
});

test("fields left as the form first showed them do not count as filled", () => {
  const fields = [
    { k: "category", v: "site-conditions", c: false },
    { k: "likelihood", v: "4", c: true },
    { k: "title", v: "Crane", c: true },
  ];
  assert.equal(filledCount(fields), 2);
  assert.equal(stored(A, NOW, [{ k: "category", v: "site-conditions", c: false }]), null);
  assert.equal(parseDraft(stored(A, NOW, fields), A, NOW)?.fields[0].c, false);
});
