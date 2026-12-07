// The Site API accepts times only as "YYYY-MM-DDTHH:MM:SS+00:00" (Laravel date_format Y-m-d\TH:i:sP), so a
// browser ISO string such as "2026-12-06T22:03:00.000Z" is refused. This turns any instant into that exact shape.

/** An instant (ISO text or epoch milliseconds) as whole-second UTC with an explicit offset, or null. */
export function apiDateTime(value) {
  let milliseconds = Number.NaN;
  if (typeof value === "number") milliseconds = value;
  if (typeof value === "string") milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) return null;
  return new Date(Math.floor(milliseconds / 1000) * 1000).toISOString().replace(/\.\d{3}Z$/, "+00:00");
}
