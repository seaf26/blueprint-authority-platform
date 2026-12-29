/**
 * Small sums behind the booking and daily-hours screens (spec 375). Plain JavaScript, so the tests load it directly. The
 * API checks everything again; these only let the screen say it first.
 */

/** @typedef {{ id: string; machineId: string | null; fromOn: string; untilOn: string; state: string }} BookedDays */
/** @typedef {{ worked: string; idle: string; fuel: string; operator: string; note: string }} DayRow */

export const HOLDING = ["approved", "sent", "arrived"];
const OUT = ["sent", "arrived"];

/** Fuel this much above the machine's usual use is pointed out. */
export const HIGH_FUEL = 1.25;

/**
 * The last day a booking keeps its machine: one that is still out past its last day keeps today too.
 * @param {BookedDays} booking
 * @param {string} today
 */
export function lastDay(booking, today) {
  return OUT.includes(booking.state) && booking.untilOn < today ? today : booking.untilOn;
}

/**
 * The booking that already has this machine on one of these days, if any.
 * @template {BookedDays} T
 * @param {readonly T[]} bookings
 * @param {string} machineId
 * @param {string} from
 * @param {string} until
 * @param {string} today
 * @param {string} [exceptId]
 * @returns {T | undefined}
 */
export function takenBy(bookings, machineId, from, until, today, exceptId) {
  return bookings.find(
    (booking) =>
      booking.machineId === machineId &&
      booking.id !== exceptId &&
      HOLDING.includes(booking.state) &&
      booking.fromOn <= until &&
      lastDay(booking, today) >= from,
  );
}

/**
 * @param {string} date
 * @param {number} days
 */
export function addDays(date, days) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

/**
 * Where a booking sits on a calendar of `length` days: 1-based first and last column, or null when outside it.
 * @param {string} from
 * @param {string} until
 * @param {string} start
 * @param {number} length
 */
export function calendarSpan(from, until, start, length) {
  const day = (/** @type {string} */ value) =>
    Math.round((Date.parse(`${value}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
  const first = Math.max(0, day(from));
  const last = Math.min(length - 1, day(until));
  return first > last ? null : { first: first + 1, last: last + 1 };
}

/** @returns {DayRow} */
export const emptyDayRow = () => ({ worked: "", idle: "", fuel: "", operator: "", note: "" });

/** @param {DayRow} row */
export const dayRowFilled = (row) => Object.values(row).some((value) => value.trim() !== "");

const number = (/** @type {string} */ value) => (value.trim() === "" ? 0 : Number(value));

/**
 * The machines to save with the report: the rows someone filled in. `wrong` names machines whose figures cannot be right.
 * @param {Record<string, DayRow>} rows
 * @param {readonly { name: string; nameAr: string | null; personId: string | null }[]} operators
 */
export function dayEntries(rows, operators) {
  const wrong = [];
  const machines = [];
  for (const [machineId, row] of Object.entries(rows)) {
    if (!dayRowFilled(row)) continue;
    const [workedHours, idleHours, fuelLitres] = [number(row.worked), number(row.idle), number(row.fuel)];
    if (
      ![workedHours, idleHours, fuelLitres].every((value) => Number.isFinite(value) && value >= 0) ||
      workedHours + idleHours > 24 ||
      fuelLitres > 20_000
    ) {
      wrong.push(machineId);
      continue;
    }
    const operatorName = row.operator.trim() || null;
    const person = operators.find(({ name, nameAr }) => operatorName !== null && [name, nameAr].includes(operatorName));
    machines.push({
      machineId,
      workedHours,
      idleHours,
      fuelLitres,
      operatorName,
      operatorPersonId: person?.personId ?? null,
      note: row.note.trim() || null,
    });
  }
  return { machines, wrong };
}

/**
 * Litres an hour when they are clearly above the machine's usual use, or null.
 * @param {DayRow} row
 * @param {number | null} usual
 */
export function highFuel(row, usual) {
  const worked = number(row.worked);
  const fuel = number(row.fuel);
  if (usual === null || !(worked > 0) || !(fuel > 0)) return null;
  const rate = fuel / worked;
  return rate >= usual * HIGH_FUEL ? rate : null;
}
