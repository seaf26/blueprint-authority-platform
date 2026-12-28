import { minorToInput, parseMoneyToMinor } from "./i18n/money.mjs";

/** A typed starting figure in minor units. Zero is an answer here, so "0" is 0 and an empty or wrong field is null. */
export function figureMinor(text, currency) {
  const plain = String(text)
    .trim()
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace("٫", ".");
  return /^0+(\.0+)?$/.test(plain) ? 0 : parseMoneyToMinor(plain, currency);
}

/** What the person typed. The advance question starts unanswered; nothing is filled in for them. */
export function formFromFigures(figures, rules, currency) {
  if (!figures) return { work: "", advance: "", paid: "", recovered: "", held: "" };
  const text = (minor) => (minor === 0 ? "0" : minorToInput(minor, currency));
  let advance = "none";
  if (figures.advance_paid_minor > 0) advance = "paid";
  else if (rules && rules.advance_basis_points > 0) advance = "app";
  return {
    work: text(figures.work_minor),
    advance,
    paid: advance === "paid" ? text(figures.advance_paid_minor) : "",
    recovered: advance === "paid" ? text(figures.advance_recovered_minor) : "",
    held: text(figures.retention_held_minor),
  };
}

/** The four starting figures to send, or the first answer that is missing or cannot be right. */
export function figuresFromForm(form, currency) {
  const refuse = (reason) => ({ ok: false, reason });
  const work = figureMinor(form.work, currency);
  if (work === null) return refuse("work");
  if (form.advance === "") return refuse("advanceAnswer");
  let paid = 0;
  let recovered = 0;
  if (form.advance === "paid") {
    paid = figureMinor(form.paid, currency);
    if (!paid) return refuse("paid");
    recovered = figureMinor(form.recovered, currency);
    if (recovered === null) return refuse("recovered");
    if (recovered > paid) return refuse("recoveredMore");
  }
  const held = figureMinor(form.held, currency);
  if (held === null) return refuse("held");
  if (recovered + held > work) return refuse("moreThanWork");
  return {
    ok: true,
    figures: {
      work_minor: work,
      advance_paid_minor: paid,
      advance_recovered_minor: recovered,
      retention_held_minor: held,
    },
  };
}

/**
 * How the advance is asked about in the rules: "percent" of the contract, "fixed" once it was approved, only its
 * recovery when it was paid before the rules ("recovering"), or not at all ("none").
 */
export function advanceMode(state, form, currency) {
  if (state.rules_version === 0) {
    if (form.advance === "none") return "none";
    if (form.advance !== "paid") return "percent";
    const paid = figureMinor(form.paid, currency);
    return paid !== null && paid === figureMinor(form.recovered, currency) ? "none" : "recovering";
  }
  if (!state.advance_fixed) return "percent";
  if (state.rules.advance_basis_points > 0) return "fixed";
  return state.so_far.advance_paid_minor > state.so_far.advance_recovered_minor ? "recovering" : "none";
}

const STEPS = ["owner-ceo", "contractor-director"];

/** Who has answered and whose turn it is: "done", "now", "next" or "stopped" for each of the two confirmations. */
export function answerSteps(proposal) {
  const waiting = { "waiting-owner": 0, "waiting-contractor": 1 }[proposal.status];
  return STEPS.map((role, index) => {
    const answer = proposal.answers.find((item) => item.role === role) ?? null;
    let state = index === waiting ? "now" : "next";
    if (answer) state = answer.answer === "confirmed" ? "done" : "stopped";
    return { role, state, answer };
  });
}

/** What the Payments page says about the rules: "your-turn", "waiting", "prepare", or null when nothing is open. */
export function rulesNotice(state) {
  if (!state.sees_rules || !state.contract_active) return null;
  if (state.can_answer) return "your-turn";
  if (["waiting-owner", "waiting-contractor", "outdated"].includes(state.proposal?.status)) return "waiting";
  return !state.has_payment_rules && state.can_prepare ? "prepare" : null;
}

const BADGES = {
  "waiting-owner": "pending",
  "waiting-contractor": "pending",
  outdated: "at-risk",
  "in-force": "approved",
  refused: "rejected",
  withdrawn: "at-risk",
};

export function proposalBadge(status) {
  return BADGES[status] ?? "pending";
}

/**
 * Marks each row that differs from the rules in force: `was` holds the old value, null for a new row, and is left out
 * when nothing changed. Rows that are gone come back apart. A `quiet` label is never called new or removed.
 */
export function markChanges(rows, before, quiet = []) {
  if (!before) return { rows: rows.map(([label, value]) => ({ label, value })), removed: [] };
  const left = [...before];
  const marked = rows.map(([label, value]) => {
    const same = left.findIndex((row) => row[0] === label && row[1] === value);
    const at = same >= 0 ? same : left.findIndex((row) => row[0] === label);
    if (at < 0) return quiet.includes(label) ? { label, value } : { label, value, was: null };
    const [[, old]] = left.splice(at, 1);
    return old === value ? { label, value } : { label, value, was: old };
  });
  return { rows: marked, removed: left.filter(([label]) => !quiet.includes(label)) };
}
