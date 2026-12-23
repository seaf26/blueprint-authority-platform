/**
 * Spec 371: the roll call on the phone, as plain functions so it can be tested without a browser. What is kept without
 * signal is identifiers, marks and times. Names are never put in it.
 */

/** Every phone in Egypt marks by the same clock, whatever time zone it is set to. */
export function clockInEgypt(date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Cairo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

/** Today in Egypt, as YYYY-MM-DD. */
export const dayInEgypt = (date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(date);

/** The month before or after, YYYY-MM. */
export function shiftMonth(month, by) {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

/** The day before or after, by the calendar alone. */
export function shiftDay(day, by) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().slice(0, 10);
}

/** A time out that is not after the time in belongs to the next day. */
export const leavesNextDay = (mark) => Boolean(mark.cameAt && mark.leftAt && mark.leftAt <= mark.cameAt);

export const sameMark = (a, b) =>
  Boolean(a && b) &&
  a.status === b.status &&
  (a.cameAt ?? null) === (b.cameAt ?? null) &&
  (a.leftAt ?? null) === (b.leftAt ?? null);

/** Present needs a time in; a time out equal to the time in is a slip. */
export const isComplete = (mark) =>
  mark.status !== "present" || (Boolean(mark.cameAt) && (mark.leftAt || null) !== mark.cameAt);

/** What the server is sent for the people whose mark changed. Only these six fields: no name can slip in. */
export function rollCallEntries(people, drafts) {
  return people
    .filter((person) => drafts[person.id])
    .map((person) => ({
      personId: person.id,
      status: drafts[person.id].status,
      cameAt: drafts[person.id].cameAt || null,
      leftAt: drafts[person.id].leftAt || null,
      savedOnPhoneAt: null,
      recordVersion: person.mark?.recordVersion ?? 0,
    }));
}

/**
 * A later save on the same day replaces what waits for that person. Everybody else keeps their own saved time, so an
 * evening save never rewrites when the morning was marked.
 */
export function mergeEntries(waiting, next) {
  const replaced = new Set(next.map((entry) => entry.personId));
  return [...waiting.filter((entry) => !replaced.has(entry.personId)), ...next];
}

/** Marks saved now for the first time get the phone's time; marks already waiting keep theirs. */
export const stampSaved = (entries, now) =>
  entries.map((entry) => ({ ...entry, savedOnPhoneAt: entry.savedOnPhoneAt ?? now.toISOString() }));

/** The marks still waiting on this phone for one place and day. A refused save is a draft the person decides about. */
export function waitingEntries(items, url) {
  return items
    .filter((item) => item.kind === "attendance" && item.status !== "refused" && item.steps[0]?.url === url)
    .sort((a, b) => a.savedAt.localeCompare(b.savedAt))
    .reduce((entries, item) => mergeEntries(entries, item.steps[0].json.marks), []);
}
