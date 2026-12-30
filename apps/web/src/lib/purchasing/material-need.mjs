// Spec 364: the same "is this above the need?" sum the API makes, so the form can say so before sending.
// The API always decides; this only warns early. Quantities are text with up to three decimals, kept as whole
// thousandths so nothing is lost to rounding.

const ARABIC_DIGITS = /[٠-٩۰-۹]/g;

/** What a person typed ("1,250.5", "٢٠") as plain text for the API, or null when it is not a quantity above zero. */
export function quantityInput(text) {
  if (typeof text !== "string") return null;
  const plain = text
    .replace(ARABIC_DIGITS, (digit) => String(digit.charCodeAt(0) & 0xf))
    .replace(/٫/g, ".")
    .replace(/[\s,٬]/g, "");
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(plain)) return null;
  return thousandths(plain) > 0 ? plain : null;
}

export function thousandths(quantity) {
  const [whole, part = ""] = String(quantity).split(".");
  return Number(whole) * 1000 + Number(part.padEnd(3, "0").slice(0, 3));
}

/** The same material written with other spaces or capitals counts as the same (as PurchasingText::key does). */
export function materialKey(material, unit) {
  const key = (value) => String(value).trim().replace(/\s+/g, " ").toLowerCase();
  return `${key(material)}|${key(unit)}`;
}

/**
 * Whether the typed lines, with what was asked before, go above what the BOQ line needs.
 * `known` is false when the line is not linked or has no signed quantity: then nothing is above.
 */
export function checkNeed(workItem, lines) {
  if (!workItem?.materials) return { known: false, over: false, unlisted: [] };
  const needs = new Map(workItem.materials.map((material) => [materialKey(material.name, material.unit), material]));
  const before = new Map(workItem.askedBefore.map((asked) => [materialKey(asked.name, asked.unit), asked.quantity]));
  const totals = new Map();
  const unlisted = [];
  for (const line of lines) {
    const quantity = quantityInput(line.quantity);
    if (!quantity || !line.material.trim() || !line.unit.trim()) continue;
    const key = materialKey(line.material, line.unit);
    totals.set(key, (totals.get(key) ?? 0) + thousandths(quantity));
    if (!needs.has(key)) unlisted.push(line.material.trim());
  }
  const over = [...totals].some(
    ([key, total]) => total + thousandths(before.get(key) ?? "0") > thousandths(needs.get(key)?.need ?? "0"),
  );
  return { known: true, over, unlisted };
}
