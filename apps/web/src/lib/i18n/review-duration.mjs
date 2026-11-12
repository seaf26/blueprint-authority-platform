/**
 * Format a persisted review deadline against an explicit reference instant.
 * Whole seconds and each unit are floored so the display never rounds up.
 */
export function formatReviewDuration(value, locale, nowTimestamp) {
  if (value === null) return null;

  const dueTimestamp = Date.parse(value);
  if (!Number.isFinite(dueTimestamp) || !Number.isFinite(nowTimestamp)) return null;

  const differenceMilliseconds = dueTimestamp - nowTimestamp;
  if (differenceMilliseconds === 0) return { value: "", overdue: false, dueNow: true, lessThanMinute: false };

  const wholeSeconds = Math.floor(Math.abs(differenceMilliseconds) / 1000);
  const overdue = differenceMilliseconds < 0;
  if (wholeSeconds < 60) return { value: "", overdue, dueNow: false, lessThanMinute: true };

  const unit = wholeSeconds >= 86_400 ? "day" : wholeSeconds >= 3600 ? "hour" : "minute";
  const divisor = unit === "minute" ? 60 : unit === "hour" ? 3600 : 86_400;
  const amount = Math.floor(wholeSeconds / divisor);
  const duration = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    style: "unit",
    unit,
    unitDisplay: "long",
    maximumFractionDigits: 0,
  }).format(amount);
  return { value: duration, overdue, dueNow: false, lessThanMinute: false };
}
