/**
 * Progress through the company's current subscription period, from the recorded start and end only.
 * Days are whole days: remaining rounds up, so the last partial day still counts as a day left.
 */
const DAY_MS = 86_400_000;

export function subscriptionPeriodProgress({ startsAt, endsAt, now }) {
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  const at = typeof now === "number" ? now : Date.parse(now);
  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(at) || end <= start) return null;

  const clamped = Math.min(Math.max(at, start), end);
  return {
    totalDays: Math.ceil((end - start) / DAY_MS),
    elapsedDays: Math.floor((clamped - start) / DAY_MS),
    remainingDays: Math.ceil((end - clamped) / DAY_MS),
    percentElapsed: Math.round(((clamped - start) / (end - start)) * 100),
    started: at >= start,
    ended: at >= end,
  };
}
