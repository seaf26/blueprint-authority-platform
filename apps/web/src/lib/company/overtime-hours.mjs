/** Spec 378: hours of overtime, as plain functions so they can be tested without a browser. The server decides again. */

const DAY = 1440;
const minuteOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** An end that is not after the start is on the next day. */
export const endsNextDay = (from, to) => Boolean(from && to) && minuteOf(to) < minuteOf(from);

/** Minutes between two clock times; 0 while one is missing or they are the same. */
export function overtimeMinutes(from, to) {
  if (!from || !to) return 0;
  return (minuteOf(to) - minuteOf(from) + DAY) % DAY;
}

const plainDigits = (text) => text.trim().replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));

/** "2", "2.5" or "2:30" hours, in either digits, as minutes. Null when it is anything else, or not whole minutes. */
export function readHours(text) {
  const plain = plainDigits(text).replace("٫", ".");
  const clock = /^(\d{1,4}):([0-5]\d)$/.exec(plain);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]) || null;
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(plain)) return null;
  const minutes = Math.round(Number(plain) * 6000) / 100;
  return Number.isInteger(minutes) && minutes > 0 ? minutes : null;
}

/** 150 minutes back as "2.5", and what is not a quarter of an hour as "2:10". */
export function writeHours(minutes) {
  if (minutes === null) return "";
  return minutes % 15 === 0
    ? String(minutes / 60)
    : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

/** A whole number in either digits; null when it is anything else. */
export function readWhole(text) {
  const plain = plainDigits(text);
  return /^\d{1,4}$/.test(plain) ? Number(plain) : null;
}

/** The limits of the company beside what these minutes would make: only the ones it entered. */
export const limitLines = (used, minutes, most) =>
  ["day", "month", "year"]
    .filter((period) => most[period] !== null)
    .map((period) => ({
      period,
      total: used[period] + minutes,
      most: most[period],
      passes: used[period] + minutes > most[period],
    }));

/** What a card says about one entry: its own state, and for agreed time what attendance shows. */
export function stageOf({ state, hours }) {
  if (state !== "agreed") return state;
  if (hours.status === "planned") return "agreed";
  if (hours.status !== "done") return "missing";
  return hours.extraState === "waiting" ? "extra" : "counted";
}
