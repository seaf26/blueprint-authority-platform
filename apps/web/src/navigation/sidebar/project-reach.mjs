// Owner decision 2026-12-09: "My projects" and the project picker also list a project a person reaches only through
// a tender or contract role. Such a project opens on that contract or tender, never on the project page (which needs
// project-wide read access), so nobody lands on an "unavailable" card.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The list item's `reach` from the API. Older servers send none: that means project-wide. Malformed means null. */
export function parseProjectReach(value) {
  if (value === undefined) return { kind: "project" };
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (value.kind === "project") return { kind: "project" };
  if (value.kind === "contract" && UUID.test(value.contract_id ?? ""))
    return { kind: "contract", contractId: value.contract_id };
  if (value.kind === "tender" && UUID.test(value.tender_id ?? "")) return { kind: "tender", tenderId: value.tender_id };
  return null;
}

/**
 * For an older server that lists only project-wide readers: the projects the person reaches through current tender
 * or contract grants and that the list left out. A contract wins over a tender on the same project. (The older server
 * cannot say whether a tender was awarded; the pages themselves still check access.)
 */
export function roleReachedFromGrants(grants, listedProjectIds) {
  const listed = new Set(listedProjectIds);
  const reached = new Map();
  const ordered = [...(grants ?? [])].sort(
    (a, b) => (a?.scope?.kind === "contract" ? 0 : 1) - (b?.scope?.kind === "contract" ? 0 : 1),
  );
  for (const grant of ordered) {
    // Spec 366: a storekeeper works on the company's Stock page; the project's own pages are closed to that role.
    if (grant?.roleId === "contractor-storekeeper") continue;
    const scope = grant?.scope;
    const projectId = scope?.projectId;
    if (typeof projectId !== "string" || !UUID.test(projectId) || listed.has(projectId) || reached.has(projectId))
      continue;
    if (scope.kind === "contract" && UUID.test(scope.contractId ?? "")) {
      reached.set(projectId, { kind: "contract", contractId: scope.contractId });
    } else if (scope.kind === "tender" && UUID.test(scope.tenderId ?? "")) {
      reached.set(projectId, { kind: "tender", tenderId: scope.tenderId });
    }
  }
  return [...reached.entries()].map(([projectId, reach]) => ({ projectId, reach }));
}

/**
 * Where choosing the project leads. A contract opens on the contract page when one of the person's grants on it can
 * read the contract, otherwise on the Site page for that contract (site roles). A tender opens on its status page.
 */
export function projectEntryHref(projectId, reach, grants = []) {
  const project = `/dashboard/projects/${encodeURIComponent(projectId)}`;
  if (!reach || reach.kind === "project") return project;
  if (reach.kind === "contract") {
    const held = (grants ?? [])
      .filter((grant) => grant?.scope?.kind === "contract" && grant.scope.contractId === reach.contractId)
      .flatMap((grant) => (Array.isArray(grant.permissionIds) ? grant.permissionIds : []));
    const canReadContract = held.includes("contract.read");
    // Spec 364: a Buyer holds nothing else on the contract, so the project opens on its material requests.
    if (held.length > 0 && held.every((permission) => permission === "purchasing.read"))
      return `/dashboard/site/material-requests?contractId=${encodeURIComponent(reach.contractId)}&projectId=${encodeURIComponent(projectId)}`;
    return canReadContract
      ? `${project}/contracts/${encodeURIComponent(reach.contractId)}`
      : `/dashboard/site?contractId=${encodeURIComponent(reach.contractId)}&projectId=${encodeURIComponent(projectId)}`;
  }
  return `/dashboard/tenders/${encodeURIComponent(reach.tenderId)}/status?projectId=${encodeURIComponent(projectId)}`;
}
