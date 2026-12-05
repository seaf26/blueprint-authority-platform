// Read-only summary of one tender for the Owner side. Every step state comes from the tender status record
// (Owner Procurement Manager only) and the opening-session record (committee, Owner CEO, procurement).
// A step whose record the viewer cannot read is "unknown", never guessed.

export const TENDER_STEPS = ["documents", "addenda", "sealedBids", "opening", "evaluation", "award"];

/**
 * @param {{ stage: string; deadlines: { bid: string }; pendingItems: unknown[]; counts: { bidSubmitted: number } } | null} status
 * @param {{ session: { bid_count: number } | null; blockers: string[]; bids: Array<{ technical_score_percentage: number | null }>; minutes: { final: boolean; attendees: Array<{ confirmed: boolean }> } | null; letter_of_award: { state: string } | null } | null} opening
 * @param {number} now epoch milliseconds
 */
export function tenderSteps(status, opening, now) {
  const opened = Boolean(opening?.session);
  const minutesFinal = Boolean(opening?.minutes?.final);
  const letter = opening?.letter_of_award ?? null;
  const letterActive = letter !== null && letter.state !== "declined";
  const deadline = status ? Date.parse(status.deadlines.bid) : Number.NaN;
  const deadlinePassed = Number.isFinite(deadline) ? deadline <= now : null;
  // Envelopes can only be opened on a published tender, so a held opening proves publication.
  let documents = "unknown";
  if (status) documents = status.stage === "draft" ? "current" : "complete";
  else if (opened) documents = "complete";

  let addenda = "unknown";
  if (status) {
    if (status.stage === "draft") addenda = "upcoming";
    else if (status.pendingItems.length > 0) addenda = "current";
    else addenda = deadlinePassed || opened ? "complete" : "current";
  } else if (opened) addenda = "complete";

  let sealedBids = "unknown";
  if (opened) sealedBids = "complete";
  else if (status) {
    if (status.stage === "draft") sealedBids = "upcoming";
    else sealedBids = deadlinePassed ? "complete" : "current";
  }

  let openingStep = "unknown";
  if (minutesFinal) openingStep = "complete";
  else if (opened) openingStep = "current";
  else if (opening) openingStep = opening.blockers.includes("bid-deadline-not-passed") ? "upcoming" : "current";
  else if (status) openingStep = deadlinePassed ? "current" : "upcoming";

  let evaluation = "unknown";
  if (letterActive) evaluation = "complete";
  else if (minutesFinal) evaluation = "current";
  else if (opening) evaluation = "upcoming";

  let award = "unknown";
  if (letter?.state === "accepted") award = "complete";
  else if (letterActive || minutesFinal) award = "current";
  else if (opening) award = "upcoming";

  return { documents, addenda, sealedBids, opening: openingStep, evaluation, award };
}

/** The step the tender is waiting on: the first one not complete, or null once every known step is complete. */
export function currentTenderStep(steps) {
  return TENDER_STEPS.find((step) => steps[step] !== "complete") ?? null;
}

/** Attendees who confirmed the latest minutes, out of all attendees. */
export function minutesConfirmations(opening) {
  const attendees = opening?.minutes?.attendees ?? [];
  return { confirmed: attendees.filter((attendee) => attendee.confirmed).length, total: attendees.length };
}

/** How many opened bids already carry a technical score. */
export function scoredBids(opening) {
  const bids = opening?.bids ?? [];
  return { scored: bids.filter((bid) => bid.technical_score_percentage !== null).length, total: bids.length };
}
