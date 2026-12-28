/**
 * The same sum as `CertificateMoney::toDate` in the API (spec 363, section 4), used only for the live example in the
 * contract draft. Amounts are whole minor units and percentages are basis points. Both sides are held to
 * `contracts/fixtures/certificate-money.fixture.json`; the certificate itself is always worked out by the API.
 */

/** A basis-point share of a non-negative amount, half-up to a whole minor unit. */
export function shareMinor(amountMinor, basisPoints) {
  return Number((BigInt(amountMinor) * BigInt(basisPoints) + 5000n) / 10000n);
}

export function certificateToDate(
  rules,
  // The last two are what had already been taken back and held when rules agreed after signing started.
  {
    contractValueMinor,
    advancePaidMinor,
    boqMinor,
    variationsMinor,
    advanceRecoveredMinor = 0,
    retentionHeldMinor = 0,
  },
) {
  const work = boqMinor + variationsMinor;
  const recovery = Math.min(
    shareMinor(work, rules.recovery_basis_points),
    Math.max(0, advancePaidMinor - advanceRecoveredMinor),
  );
  const fullRetention = shareMinor(work, rules.retention_basis_points);
  const retention =
    rules.retention_limit_basis_points === null
      ? fullRetention
      : Math.min(
          fullRetention,
          Math.max(0, shareMinor(contractValueMinor, rules.retention_limit_basis_points) - retentionHeldMinor),
        );
  const net = work - recovery - retention;
  const vat = rules.vat
    ? shareMinor(
        work - (rules.vat.after_recovery ? recovery : 0) - (rules.vat.after_retention ? retention : 0),
        rules.vat.basis_points,
      )
    : 0;
  const deductions = rules.deductions.map((line) => shareMinor(line.base === "net" ? net : work, line.basis_points));
  return {
    boq: boqMinor,
    variations: variationsMinor,
    work,
    recovery,
    retention,
    net,
    vat,
    deductions,
    to_pay: net + vat - deductions.reduce((sum, amount) => sum + amount, 0),
  };
}

/** Basis points from what a person typed as a percentage (at most two decimals, Arabic digits allowed), or null. */
export function percentToBasisPoints(text) {
  const plain = String(text)
    .trim()
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace("٫", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(plain)) return null;
  const [whole, fraction = ""] = plain.split(".");
  const basisPoints = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return basisPoints <= 10000 ? basisPoints : null;
}
