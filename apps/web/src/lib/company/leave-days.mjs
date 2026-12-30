/** Spec 377: counting days of leave, as plain functions so they can be tested without a browser. The server counts again. */

/** Days from the first to the last, leaving out the days of the week the company does not count (0 is Sunday). */
export function countLeaveDays(first, last, uncounted) {
  if (!first || !last || last < first) return 0;
  let count = 0;
  for (
    const day = new Date(`${first}T00:00:00Z`);
    day.toISOString().slice(0, 10) <= last;
    day.setUTCDate(day.getUTCDate() + 1)
  ) {
    if (!uncounted.includes(day.getUTCDay())) count += 1;
  }
  return count;
}

/** "2.5" typed in either digits, as whole or half days; null when it is anything else. */
export function readDays(text) {
  const plain = text
    .trim()
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace("٫", ".")
    .replace("−", "-");
  if (!/^-?\d{1,3}(\.[05])?$/.test(plain)) return null;
  const days = Number(plain);
  return Math.abs(days) <= 366 ? days : null;
}

/** What is left once these days are taken too. Null when the days are not entered, or the type has no yearly amount. */
export const leftAfter = (balance, days) => (balance.left === null ? null : balance.left - balance.waiting - days);
