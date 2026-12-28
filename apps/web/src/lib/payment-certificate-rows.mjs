import { shareMinor } from "./certificate-money.mjs";
import { formatMoneyMinor } from "./i18n/money.mjs";

/** An amount for a table whose heading already names the currency: "3,080,000.00". */
export function amountOnly(minor, currency, locale) {
  const text = formatMoneyMinor(minor, currency, locale);
  return typeof currency === "string" && text.startsWith(`${currency} `) ? text.slice(currency.length + 1) : text;
}

/** 1250 -> "12.5%" (Arabic digits and sign on Arabic screens). */
export function percentText(basisPoints, locale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    style: "percent",
    maximumFractionDigits: 2,
  }).format(basisPoints / 10000);
}

const vatBase = (vat) =>
  vat.after_recovery && vat.after_retention
    ? "net"
    : vat.after_recovery
      ? "afterRecovery"
      : vat.after_retention
        ? "afterRetention"
        : "work";

/**
 * The lines of a payment certificate in reading order (spec 363, section 4), the same on screen and on paper. Every
 * figure comes from the server; nothing is worked out here. Amounts taken off are returned below zero.
 */
export function certificateRows(calculation, locale, copy) {
  const { rules, before, this_certificate: current, to_date: toDate } = calculation;
  const rate = (basisPoints, base) =>
    copy.rateOf.replace("{rate}", percentText(basisPoints, locale)).replace("{base}", copy.bases[base]);
  const row = (key, label, hint, pick, options = {}) => {
    const sign = options.takenOff ? -1 : 1;
    const value = (figures) => sign * pick(figures) || 0;
    return {
      key,
      label,
      hint,
      before: value(before),
      current: value(current),
      toDate: value(toDate),
      kind: options.kind ?? "line",
    };
  };
  const rows = [row("boq", copy.rows.boq, copy.rows.boqHint, (figures) => figures.boq)];
  if (toDate.variations !== 0 || before.variations !== 0) {
    rows.push(row("variations", copy.rows.variations, null, (figures) => figures.variations));
    rows.push(row("work", copy.rows.work, null, (figures) => figures.work, { kind: "subtotal" }));
  }
  // What was taken back and held before rules agreed after signing counts towards the advance and the limit.
  const start = calculation.starting_figures;
  if (rules.recovery_basis_points > 0 || toDate.recovery !== 0) {
    const recovered = toDate.recovery + (start?.advance_recovered_minor ?? 0);
    const done = calculation.advance_paid_minor > 0 && recovered >= calculation.advance_paid_minor;
    rows.push(
      row(
        "recovery",
        copy.rows.recovery,
        done ? copy.rows.recoveryDone : rate(rules.recovery_basis_points, "work"),
        (figures) => figures.recovery,
        { takenOff: true },
      ),
    );
  }
  if (rules.retention_basis_points > 0 || toDate.retention !== 0) {
    const limit =
      rules.retention_limit_basis_points === null
        ? null
        : shareMinor(calculation.contract_value_minor, rules.retention_limit_basis_points);
    let hint = rate(rules.retention_basis_points, "work");
    if (limit !== null && toDate.retention + (start?.retention_held_minor ?? 0) >= limit)
      hint = copy.rows.retentionDone;
    if (calculation.retention_closed) hint = copy.rows.retentionClosed;
    rows.push(row("retention", copy.rows.retention, hint, (figures) => figures.retention, { takenOff: true }));
  }
  if (rows.some((line) => line.key === "recovery" || line.key === "retention")) {
    rows.push(row("net", copy.rows.net, null, (figures) => figures.net, { kind: "subtotal" }));
  }
  if (rules.vat)
    rows.push(row("vat", copy.rows.vat, rate(rules.vat.basis_points, vatBase(rules.vat)), (figures) => figures.vat));
  rules.deductions.forEach((deduction, index) => {
    rows.push(
      row(
        `deduction-${index}`,
        locale === "ar" ? deduction.name_ar : deduction.name_en,
        rate(deduction.basis_points, deduction.base),
        (figures) => figures.deductions[index] ?? 0,
        { takenOff: true },
      ),
    );
  });
  rows.push(row("to-pay", copy.rows.toPay, null, (figures) => figures.to_pay, { kind: "total" }));
  return rows;
}

const STEP_OF_STAGE = {
  "with-quantity-surveyor": 1,
  "with-resident-engineer": 2,
  returned: 0,
  "with-owner": 3,
  disputed: 2,
  "amount-missing": 3,
  approved: 4,
  "part-paid": 4,
  paid: 5,
  "nothing-to-pay": 5,
};

/** How many of the five steps (claimed, checked, certified, approved, paid) are done; the next one is where it is now. */
export function stepsDone(stage) {
  return STEP_OF_STAGE[stage] ?? 0;
}

const BADGE_OF_STAGE = {
  "with-quantity-surveyor": "in-review",
  "with-resident-engineer": "in-review",
  returned: "at-risk",
  "with-owner": "pending",
  disputed: "at-risk",
  "amount-missing": "at-risk",
  approved: "approved",
  "part-paid": "in-review",
  paid: "approved",
  "nothing-to-pay": "approved",
};

/** The certificate's stage in the app's one status vocabulary. */
export function stageBadge(stage) {
  return BADGE_OF_STAGE[stage] ?? "pending";
}
