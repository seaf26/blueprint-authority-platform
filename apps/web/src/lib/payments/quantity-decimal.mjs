const DECIMAL = /^(?:0|[1-9][0-9]{0,20})(?:\.[0-9]{1,9})?$/;

function normalizedDecimal(value) {
  if (typeof value !== "string" || !DECIMAL.test(value)) return null;

  const [integerPart, fractionalPart = ""] = value.split(".");
  return {
    integer: integerPart,
    fraction: fractionalPart.replace(/0+$/, ""),
  };
}

/**
 * Compare accepted decimal quantities without converting them to imprecise JS numbers.
 * @param {string} claimedQuantity
 * @param {string} availableQuantity
 * @returns {boolean}
 */
export function isQuantityWithinAvailable(claimedQuantity, availableQuantity) {
  const claimed = normalizedDecimal(claimedQuantity);
  const available = normalizedDecimal(availableQuantity);
  if (claimed === null || available === null) return false;

  if (claimed.integer.length !== available.integer.length) {
    return claimed.integer.length < available.integer.length;
  }
  if (claimed.integer !== available.integer) return claimed.integer < available.integer;

  const precision = Math.max(claimed.fraction.length, available.fraction.length);
  return claimed.fraction.padEnd(precision, "0") <= available.fraction.padEnd(precision, "0");
}
