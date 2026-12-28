import { percentToBasisPoints } from "./certificate-money.mjs";

function side(after) {
  if (after === undefined) return "";
  return after ? "after" : "before";
}

/** What the person typed: percentages as text, and unanswered questions as "". Nothing is filled in for them. */
export function formFromRules(rules) {
  const percent = (basisPoints) => (basisPoints / 100).toString();
  if (!rules)
    return {
      advance: "",
      recovery: "",
      limit: "",
      release: "",
      hasVat: "",
      vatRate: "",
      afterRecovery: "",
      afterRetention: "",
      deductions: [],
    };
  return {
    advance: percent(rules.advance_basis_points),
    recovery: rules.recovery_basis_points === 0 ? "" : percent(rules.recovery_basis_points),
    limit: rules.retention_limit_basis_points === null ? "" : percent(rules.retention_limit_basis_points),
    release: percent(rules.completion_release_basis_points),
    hasVat: rules.vat ? "yes" : "no",
    vatRate: rules.vat ? percent(rules.vat.basis_points) : "",
    afterRecovery: side(rules.vat?.after_recovery),
    afterRetention: side(rules.vat?.after_retention),
    deductions: rules.deductions.map((line) => ({
      nameEn: line.name_en,
      nameAr: line.name_ar,
      rate: percent(line.basis_points),
      base: line.base,
    })),
  };
}

/**
 * The rules to send, or the first answer that is missing or wrong. On a signed contract the advance may be asked about
 * differently: "recovering" and "none" mean it is not a percentage of these rules (see advanceMode).
 */
export function rulesFromForm(form, retentionBasisPoints, advanceMode = "percent") {
  const refuse = (reason) => ({ ok: false, reason });
  const asked = advanceMode === "percent" || advanceMode === "fixed";
  const advance = asked ? percentToBasisPoints(form.advance) : 0;
  if (advance === null) return refuse("advance");
  // The recovery field is not shown when there is no advance.
  const recovers = advance > 0 || advanceMode === "recovering";
  const recovery = recovers ? percentToBasisPoints(form.recovery) : 0;
  if (recovery === null || (recovers && recovery === 0)) return refuse("recovery");
  const limit = form.limit.trim() === "" ? null : percentToBasisPoints(form.limit);
  if (limit === null && form.limit.trim() !== "") return refuse("limit");
  const release = percentToBasisPoints(form.release);
  if (release === null) return refuse("release");

  let vat = null;
  if (form.hasVat === "yes") {
    const rate = percentToBasisPoints(form.vatRate);
    if (!rate) return refuse("vatRate");
    if (form.afterRecovery === "" || form.afterRetention === "") return refuse("vatBase");
    vat = {
      basis_points: rate,
      after_recovery: form.afterRecovery === "after",
      after_retention: form.afterRetention === "after",
    };
  } else if (form.hasVat !== "no") return refuse("vat");

  const deductions = [];
  for (const line of form.deductions) {
    const rate = percentToBasisPoints(line.rate);
    if (line.nameEn.trim() === "" || line.nameAr.trim() === "" || !rate || line.base === "") return refuse("deduction");
    deductions.push({ name_en: line.nameEn.trim(), name_ar: line.nameAr.trim(), basis_points: rate, base: line.base });
  }
  if (recovery + retentionBasisPoints + deductions.reduce((sum, line) => sum + line.basis_points, 0) > 10000)
    return refuse("exceed");
  return {
    ok: true,
    rules: {
      advance_basis_points: advance,
      recovery_basis_points: recovery,
      retention_limit_basis_points: limit,
      completion_release_basis_points: release,
      vat,
      deductions,
    },
  };
}
