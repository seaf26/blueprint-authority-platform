/**
 * Spec 373: a day sheet of daily-paid workers on the phone, as plain functions so it can be tested without a browser.
 * What is kept without signal is identifiers, ticks and numbers. Names, phones, ID numbers and rates are never put in it.
 */

const lineKey = (line) => `${line.subcontractorId}/${line.tradeId}`;

/** What the server is sent: only these fields, so no name can slip in. `ticks` is worker id → came or not. */
export function sheetEntries(sheet, { ticks, counts }) {
  const versions = new Map(sheet.workers.map((worker) => [worker.id, worker.recordVersion]));
  const lines = new Map(sheet.counts.map((line) => [lineKey(line), line.recordVersion]));
  return {
    ticks: Object.entries(ticks)
      .filter(([id]) => versions.has(id))
      .map(([id, came]) => ({ workerId: id, came, savedOnPhoneAt: null, recordVersion: versions.get(id) })),
    counts: counts.map((line) => ({
      subcontractorId: line.subcontractorId,
      tradeId: line.tradeId,
      headcount: line.headcount,
      savedOnPhoneAt: null,
      recordVersion: lines.get(lineKey(line)) ?? 0,
    })),
  };
}

/** "Nobody came" on a sheet nobody has touched: every worker on it is sent as not here, so the day can be approved. */
export const nobodyCame = (sheet) =>
  sheetEntries(sheet, { ticks: Object.fromEntries(sheet.workers.map(({ id }) => [id, false])), counts: [] });

/** A later save of the same day replaces what waits for the same worker or line; the rest keeps its own saved time. */
export function mergeSheets(waiting, next) {
  const workers = new Set(next.ticks.map(({ workerId }) => workerId));
  const lines = new Set(next.counts.map(lineKey));
  return {
    ticks: [...waiting.ticks.filter(({ workerId }) => !workers.has(workerId)), ...next.ticks],
    counts: [...waiting.counts.filter((line) => !lines.has(lineKey(line))), ...next.counts],
  };
}

export function stampSheet(sheet, now) {
  const stamp = (entry) => ({ ...entry, savedOnPhoneAt: entry.savedOnPhoneAt ?? now.toISOString() });
  return { ticks: sheet.ticks.map(stamp), counts: sheet.counts.map(stamp) };
}

/** What still waits on this phone for one site and day. A refused save is a draft the person decides about. */
export function waitingSheet(items, url) {
  return items
    .filter((item) => item.kind === "workers" && item.status !== "refused" && item.steps[0]?.url === url)
    .sort((a, b) => a.savedAt.localeCompare(b.savedAt))
    .reduce((sheet, item) => mergeSheets(sheet, item.steps[0].json), { ticks: [], counts: [] });
}

/** People by trade: own workers who came and subcontractors' numbers, in the company's own order of trades. */
export function tradeTotals(trades, cameTradeIds, counts) {
  return trades
    .map(({ id }) => ({
      tradeId: id,
      own: cameTradeIds.filter((tradeId) => tradeId === id).length,
      subcontractors: counts.filter(({ tradeId }) => tradeId === id).reduce((sum, { headcount }) => sum + headcount, 0),
    }))
    .filter(({ own, subcontractors }) => own + subcontractors > 0);
}

/** A trade in the daily report is read by people of both languages: "Carpenter | نجار مسلح". */
export const bothNames = ({ nameEn, nameAr }) => [nameEn, nameAr].filter(Boolean).join(" | ");

/**
 * What the approved headcount puts in the daily report: only into empty boxes, unless the person asks to replace.
 * Null when there is nothing to put.
 */
export function reportFill(headcount, current, replace = false) {
  if (headcount?.state !== "approved") return null;
  const total = String(headcount.total);
  const typed = current.workers.some((row) => row.trade?.trim() || row.count !== null || row.notes?.trim());
  const workers = headcount.trades.map((trade) => ({ trade: bothNames(trade), count: trade.count, notes: null }));
  const fill = {
    ...((replace || current.labourCount.trim() === "") && current.labourCount !== total ? { labourCount: total } : {}),
    ...((replace || !typed) && workers.length > 0 && JSON.stringify(workers) !== JSON.stringify(current.workers)
      ? { workers }
      : {}),
  };
  return Object.keys(fill).length > 0 ? fill : null;
}
