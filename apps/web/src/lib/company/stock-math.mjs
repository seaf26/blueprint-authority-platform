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
