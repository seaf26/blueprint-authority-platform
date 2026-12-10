// Read-only summaries for the Portfolio overview. Every value is derived from records the API already returned;
// nothing here decides policy. A null input means the viewer's role cannot see that record.

export const DESIGN_DISCIPLINES = ["architectural", "structural", "mep", "low-current", "civil"];

/** Freeze state of one discipline: frozen, stale (drawings changed after freezing), blocked, draft or none. */
export function disciplineFreezeState(readiness, discipline) {
  const reasons = readiness.blockers.find((blocker) => blocker.discipline === discipline)?.reasons ?? [];
  const pkg = readiness.packages.find((candidate) => candidate.discipline === discipline);
  if (reasons.some((reason) => reason.type === "freeze-snapshot-stale")) return "stale";
  if (pkg?.state === "frozen") return "frozen";
  if (reasons.some((reason) => reason.type === "freeze-conditions-blocked")) return "blocked";
  if (pkg?.state === "draft") return "draft";
  return "none";
}

/** Count of unapproved drawings and open major comments holding disciplines back. */
export function openFreezeBlockers(readiness) {
  return readiness.blockers.reduce(
    (total, blocker) =>
      total +
      blocker.reasons.reduce(
        (sum, reason) => sum + (reason.type === "freeze-conditions-blocked" ? (reason.blockers?.length ?? 0) : 0),
        0,
      ),
    0,
  );
}

/** Furthest stage reached, from the project's contracts and design readiness. */
export function projectStage(readiness, contracts) {
  const list = contracts ?? [];
  if (list.some((contract) => contract.state === "Active" && contract.siteActivation === "Available"))
    return "siteActive";
  if (list.some((contract) => contract.state === "Active")) return "contractActive";
  if (list.some((contract) => contract.state === "Draft")) return "contractDraft";
  if (readiness?.ready) return "tenderReady";
  return "design";
}

/**
 * The stage to show for a project, or null when the viewer cannot see enough to say. A person who cannot see contracts
 * looks the same as a project with none, so past "design" the stage is unknown to anyone outside the owner company.
 */
export function knownProjectStage(readinessResult, contractsResult, ownerView) {
  const readiness = readinessResult?.status === "ready" ? readinessResult : null;
  const contracts = contractsResult?.status === "ready" ? contractsResult.contracts : null;
  const contractsSeen = Boolean(contracts && contracts.length > 0);
  // An empty contract list on its own says nothing: a company member without contract access receives exactly that.
  if (!readiness && !contractsSeen) return null;
  if (!ownerView && !contractsSeen && readiness?.ready) return null;
  return projectStage(readiness, contracts);
}

/** Totals for the summary cards; disciplines are only counted for projects whose design the viewer can see. */
export function portfolioTotals(rows) {
  let frozen = 0;
  let disciplines = 0;
  let activeContracts = 0;
  let sitesActive = 0;
  for (const row of rows) {
    if (row.readiness) {
      disciplines += DESIGN_DISCIPLINES.length;
      frozen += DESIGN_DISCIPLINES.filter(
        (discipline) => disciplineFreezeState(row.readiness, discipline) === "frozen",
      ).length;
    }
    for (const contract of row.contracts ?? []) {
      if (contract.state === "Active") activeContracts += 1;
      if (contract.state === "Active" && contract.siteActivation === "Available") sitesActive += 1;
    }
  }
  return { frozen, disciplines, activeContracts, sitesActive };
}
