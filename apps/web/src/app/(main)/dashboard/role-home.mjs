// Decides which home screen an account sees after sign-in, and shapes the "needs me now" list.
// Pure functions only: every value comes from records the API already returned; nothing here decides policy.

/** Owner and Client accounts share the owner home. Anything else, or more than one type, keeps the portfolio. */
export function homeKindFor(companyTypes) {
  const types = new Set(companyTypes ?? []);
  const home = [];
  if (types.has("Owner") || types.has("Client")) home.push("owner");
  if (types.has("Consultant")) home.push("consultant");
  if (types.has("Contractor")) home.push("contractor");
  if (types.has("Platform") || home.length !== 1) return "portfolio";
  return home[0];
}

/** First `max` items, plus how many were left out. */
export function capItems(items, max) {
  const list = items ?? [];
  const limit = Math.max(0, max);
  return { shown: list.slice(0, limit), more: Math.max(0, list.length - limit) };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Status for something with a due time: overdue once past, at-risk inside three days, otherwise pending. */
export function dueStatus(due, now) {
  const time = new Date(due ?? "").getTime();
  if (Number.isNaN(time)) return "pending";
  if (time < now) return "overdue";
  if (time - now <= 3 * DAY_MS) return "at-risk";
  return "pending";
}

/** Waiting items, items that are late or close to late, and active projects, for the three summary tiles. */
export function homeCounts(groups, projectCount) {
  const items = (groups ?? []).flatMap((group) => group.items);
  return {
    waiting: items.length,
    late: items.filter((item) => item.status === "overdue" || item.status === "at-risk").length,
    projects: projectCount,
  };
}

/** Earliest due first, then the rest in the order given. */
export function sortByDue(items) {
  return [...items].sort((a, b) => {
    const left = a.due ? new Date(a.due).getTime() : Number.POSITIVE_INFINITY;
    const right = b.due ? new Date(b.due).getTime() : Number.POSITIVE_INFINITY;
    return left - right;
  });
}
