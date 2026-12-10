const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATES = new Set(["draft", "published", "closed"]);

const time = (value) => (typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null);
const count = (value) => (Number.isInteger(value) && value >= 0 ? value : null);

/** Reads the server's list of a project's tenders; anything unexpected is treated as no list at all. */
export function parseProjectTenders(data, projectId) {
  if (!data || data.projectId !== projectId || !Array.isArray(data.items)) return null;
  const items = [];
  for (const item of data.items) {
    if (!item || !UUID.test(item.tenderId) || typeof item.packageNumber !== "string" || !STATES.has(item.state)) {
      return null;
    }
    const counts = item.counts && {
      registered: count(item.counts.registered),
      qualified: count(item.counts.qualified),
      bidSubmitted: count(item.counts.bidSubmitted),
    };
    items.push({
      tenderId: item.tenderId,
      packageNumber: item.packageNumber,
      state: item.state,
      issuedAt: time(item.issuedAt),
      bidDeadline: time(item.bidDeadline),
      openingAt: time(item.openingAt),
      openedAt: time(item.openedAt),
      awardState: typeof item.awardState === "string" ? item.awardState : null,
      counts: counts && Object.values(counts).every((value) => value !== null) ? counts : null,
      links: {
        status: item.links?.status === true,
        openingSession: item.links?.openingSession === true,
        addenda: item.links?.addenda === true,
      },
    });
  }
  return { canCreate: data.canCreate === true, items };
}

/** Where a tender stands today, from the earliest step that is still open. */
export function tenderStep(item, now) {
  if (item.awardState === "accepted") return "awardAccepted";
  if (item.awardState === "declined") return "awardDeclined";
  if (item.awardState !== null) return "awardSent";
  if (item.openedAt) return "evaluating";
  if (item.state === "draft") return "draft";
  if (item.bidDeadline && Date.parse(item.bidDeadline) > now) return "bidding";
  return item.state === "closed" ? "closed" : "waitingOpening";
}
