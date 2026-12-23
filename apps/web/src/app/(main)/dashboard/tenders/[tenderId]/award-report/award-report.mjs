// Stitch "award recommendation report", owner decision 2026-12-06: a summary of the opened tender for the CEO. It
// lists each bid's technical score, pass-mark result, minutes price and price rank, the minutes confirmations and the
// CEO's award. There is no committee recommendation step, so no bid is labelled "recommended" here.
// The data is the opening-session read the committee, CEO and procurement manager already see; these helpers only
// check it and arrange it.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LETTER_STATES = ["issued", "accepted", "declined"];

const isUuid = (value) => typeof value === "string" && UUID.test(value);
const isText = (value) => typeof value === "string";
const isTime = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));
const optionalText = (value) => (typeof value === "string" && value.trim() !== "" ? value : null);
const isMinor = (value) => Number.isSafeInteger(value) && value >= 0;
const isCurrency = (value) => typeof value === "string" && /^[A-Z]{3}$/.test(value);
const isPercent = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;

function parseBid(value, entries) {
  if (!value || !isUuid(value.bid_id) || !isText(value.company_label) || !isTime(value.received_at)) return null;
  const score = value.technical_score_percentage;
  if (score !== null && !isPercent(score)) return null;
  const meets = value.meets_pass_mark ?? null;
  if (meets !== null && typeof meets !== "boolean") return null;
  const entry = entries.get(value.bid_id) ?? null;
  return {
    bidId: value.bid_id,
    company: value.company_label,
    receivedAt: value.received_at,
    score,
    meetsPassMark: meets,
    price: entry ? { minor: entry.total_minor, currency: entry.currency } : null,
    remarks: entry ? optionalText(entry.remarks) : null,
  };
}

function parseMinutes(value) {
  if (value === null || value === undefined) return { minutes: null, entries: new Map() };
  if (!isUuid(value.minutes_id) || !Number.isSafeInteger(value.version) || value.version < 1) return null;
  if (!Array.isArray(value.entries) || !Array.isArray(value.attendees) || typeof value.final !== "boolean") return null;
  const entries = new Map();
  for (const entry of value.entries) {
    if (!entry || !isUuid(entry.bid_id) || !isMinor(entry.total_minor) || !isCurrency(entry.currency)) return null;
    entries.set(entry.bid_id, entry);
  }
  const confirmedAt = new Map(
    (Array.isArray(value.confirmations) ? value.confirmations : [])
      .filter((item) => item && isUuid(item.account_id) && isTime(item.confirmed_at))
      .map((item) => [item.account_id, item.confirmed_at]),
  );
  const attendees = [];
  for (const item of value.attendees) {
    if (!item || !isUuid(item.account_id) || !isText(item.label) || typeof item.confirmed !== "boolean") return null;
    attendees.push({
      label: item.label,
      confirmed: item.confirmed,
      confirmedAt: item.confirmed ? (confirmedAt.get(item.account_id) ?? null) : null,
    });
  }
  return {
    minutes: {
      version: value.version,
      recordedAt: isTime(value.recorded_at) ? value.recorded_at : null,
      notes: optionalText(value.notes),
      final: value.final,
      attendees,
    },
    entries,
  };
}

function parseLetter(value) {
  if (value === null || value === undefined) return { letter: null };
  if (!isText(value.company_label) || !isMinor(value.amount_minor) || !isCurrency(value.currency)) return null;
  if (!LETTER_STATES.includes(value.state)) return null;
  return {
    letter: {
      company: value.company_label,
      amountMinor: value.amount_minor,
      currency: value.currency,
      state: value.state,
      awardedAt: isTime(value.awarded_at) ? value.awarded_at : null,
      reason: optionalText(value.reason),
      differsReason: optionalText(value.differs_reason),
      respondedAt: isTime(value.responded_at) ? value.responded_at : null,
      responseReason: optionalText(value.response_reason),
    },
  };
}

/** The opening-session read as the report needs it, or null when the answer is not what the API promises. */
export function parseAwardReport(data, tenderId) {
  if (!data || typeof data !== "object" || !isUuid(data.tender_id) || !isUuid(data.project_id)) return null;
  if (typeof tenderId !== "string" || data.tender_id.toLowerCase() !== tenderId.toLowerCase()) return null;
  if (!Array.isArray(data.bids)) return null;
  const passMark = data.technical_pass_mark_percentage ?? null;
  if (passMark !== null && !isPercent(passMark)) return null;
  const session = data.session ?? null;
  if (session !== null && (!isTime(session.opened_at) || !Number.isSafeInteger(session.bid_count))) return null;
  const minutes = parseMinutes(data.minutes);
  const letter = parseLetter(data.letter_of_award);
  if (!minutes || !letter) return null;
  const bids = data.bids.map((bid) => parseBid(bid, minutes.entries));
  if (bids.includes(null)) return null;
  return {
    tenderId: data.tender_id,
    packageNumber: optionalText(data.package_number),
    projectId: data.project_id,
    openedAt: session ? session.opened_at : null,
    passMark,
    bids,
    minutes: minutes.minutes,
    letter: letter.letter,
  };
}

/**
 * Bids by minutes price, lowest first, then bids without a price in the order they were received. Equal prices share
 * a rank (1, 2, 2, 4). Ranks and differences are left out when the prices are not all in one currency.
 */
export function rankBids(bids) {
  const priced = bids.filter((bid) => bid.price !== null).sort((a, b) => a.price.minor - b.price.minor);
  const unpriced = bids.filter((bid) => bid.price === null);
  const oneCurrency = new Set(priced.map((bid) => bid.price.currency)).size <= 1;
  const lowest = priced[0]?.price.minor ?? null;
  const rows = priced.map((bid) => {
    const rank = oneCurrency ? priced.findIndex((other) => other.price.minor === bid.price.minor) + 1 : null;
    const difference =
      oneCurrency && lowest !== null && lowest > 0
        ? Math.round(((bid.price.minor - lowest) / lowest) * 1000) / 10
        : null;
    return { ...bid, rank, differencePercent: difference };
  });
  return [...rows, ...unpriced.map((bid) => ({ ...bid, rank: null, differencePercent: null }))];
}

/** Counts for the report's summary tiles. meetingPassMark is null when no pass mark is set. */
export function awardSummary(report) {
  const bids = report.bids;
  return {
    received: bids.length,
    scored: bids.filter((bid) => bid.score !== null).length,
    meetingPassMark: report.passMark === null ? null : bids.filter((bid) => bid.meetsPassMark === true).length,
    priced: bids.filter((bid) => bid.price !== null).length,
    confirmed: report.minutes ? report.minutes.attendees.filter((item) => item.confirmed).length : 0,
    attendees: report.minutes ? report.minutes.attendees.length : 0,
  };
}

/** A minor-unit amount as "142,500.00 EGP" (Arabic digits on Arabic pages). */
export function formatMinor(minor, currency, locale) {
  const value = (minor / 100).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${value} ${currency}`;
}
