/** Quantities on the Stock pages (spec 366): at most three places, compared as whole thousandths like the API does. */

/** Reads a typed quantity: Arabic digits, thousands commas, and at most three places. Null when it is not one. */
export function quantityFrom(raw) {
  const text = raw
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/\u066b/g, ".")
    .replace(/[\u066c,\s]/g, "");
  if (!/^\d{1,10}(\.\d{1,3})?$/.test(text)) return null;
  const value = Number(text);
  return value <= 1_000_000_000 ? value : null;
}

/** What the plan says when this much more goes to a BOQ item; null while it is inside the plan or there is none. */
export function overPlan(work, workItemId, materialId, extra) {
  const use = work.find((item) => item.id === workItemId)?.uses.find((one) => one.materialId === materialId);
  if (!use || use.planned === null) return null;
  return Math.round((use.given + extra) * 1000) > Math.round(use.planned * 1000)
    ? { planned: use.planned, given: use.given }
    : null;
}

/**
 * What to ask another store for: back to the lowest level plus 14 days of use when the use is known, less what is here,
 * on the way or already asked for. Whole units, never more than the other store holds. Null when nothing is missing.
 */
export function askSuggestion(row, available) {
  const asked = row.others.reduce((sum, one) => sum + (one.asked?.quantity ?? 0), 0);
  const missing = row.lowest + (row.usedPerDay ?? 0) * 14 - row.quantity - row.onRoad - asked;
  const wanted = Math.min(Math.ceil(Math.round(missing * 1000) / 1000), available ?? Number.POSITIVE_INFINITY);
  return wanted > 0 ? wanted : null;
}

/** The company's store material a library material most likely is: the same name, and of two the one with the same unit. */
export function linkSuggestion(need, materials) {
  const plain = (text) => (text ?? "").trim().toLowerCase();
  const same = materials.filter(
    (one) =>
      one.active && plain(need.name) && [one.nameEn, one.nameAr].some((name) => plain(name) === plain(need.name)),
  );
  return (same.find((one) => one.unitKey === need.unitKey) ?? same[0])?.id ?? null;
}
