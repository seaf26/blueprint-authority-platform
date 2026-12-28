const NOTHING_TO_DO = ["paid", "paid-before", "not-needed", "with-rest", "nothing-held"];

/** The app's one status vocabulary for where an advance, a return of retention or a settlement stands. */
export function advanceBadge(status) {
  if (NOTHING_TO_DO.includes(status)) return "approved";
  return status === "part-paid" ? "in-review" : "pending";
}

/**
 * A date-and-time field's value ("2026-12-27T10:30") as the API wants it, with the offset of the person who typed it
 * ("2026-12-27T10:30:00+02:00"); null when the field is empty or not a real time. offsetMinutes is minutes ahead of UTC.
 */
export function transferTime(local, offsetMinutes) {
  const parts = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(:\d{2})?$/.exec(local ?? "");
  if (!parts) return null;
  const moment = new Date(`${parts[1]}:00`);
  if (Number.isNaN(moment.getTime())) return null;
  const offset = offsetMinutes ?? -moment.getTimezoneOffset();
  const sign = offset < 0 ? "-" : "+";
  const two = (value) => String(value).padStart(2, "0");
  return `${parts[1]}:00${sign}${two(Math.floor(Math.abs(offset) / 60))}:${two(Math.abs(offset) % 60)}`;
}

/** 1000 basis points reads as 10% in the reader's language. */
export function percent(basisPoints, locale) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    style: "percent",
    maximumFractionDigits: 2,
  }).format(basisPoints / 10_000);
}
