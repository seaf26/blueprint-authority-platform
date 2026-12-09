// The project (and contract) a person last opened stays chosen while they move between dashboard pages,
// including pages whose address names no project, and after a reload (owner report 2026-12-09:
// "when I switch between tabs the project I select got removed").

export const REMEMBERED_WORK_CONTEXT_COOKIE = "ba_work_context";
/** Kept for 30 days; it only remembers a choice, it grants nothing. */
export const REMEMBERED_WORK_CONTEXT_MAX_AGE = 60 * 60 * 24 * 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function clean(projectId, contractId) {
  if (typeof projectId !== "string" || !UUID.test(projectId)) return {};
  return typeof contractId === "string" && UUID.test(contractId) ? { projectId, contractId } : { projectId };
}

/**
 * Reads the remembered choice. It is ignored when it was saved by another account on this browser,
 * or when the account can no longer see that project (`permittedProjectIds` is null when the list is incomplete).
 */
export function parseRememberedWorkContext(value, accountId, permittedProjectIds) {
  if (typeof value !== "string" || value === "" || !accountId) return {};
  let saved;
  try {
    saved = JSON.parse(decodeURIComponent(value));
  } catch {
    return {};
  }
  if (!saved || typeof saved !== "object" || saved.account !== accountId) return {};
  const context = clean(saved.projectId, saved.contractId);
  if (!context.projectId) return {};
  if (permittedProjectIds && !permittedProjectIds.includes(context.projectId)) return {};
  return context;
}

export function serializeRememberedWorkContext(accountId, context) {
  const { projectId, contractId } = clean(context?.projectId, context?.contractId);
  return encodeURIComponent(JSON.stringify({ account: accountId, projectId, contractId }));
}

/**
 * The project and contract the dashboard works in: the page address wins; pages without one keep the last choice.
 * Opening a project keeps its remembered contract; opening another project forgets the old contract.
 */
export function rememberWorkContext(remembered, fromAddress) {
  const address = clean(fromAddress?.projectId, fromAddress?.contractId);
  const previous = clean(remembered?.projectId, remembered?.contractId);
  if (!address.projectId) return previous;
  if (address.contractId) return address;
  if (previous.projectId === address.projectId && previous.contractId) return previous;
  return address;
}

/**
 * The contract to open on its own when a project is chosen and no contract is open yet: the project's only
 * contract, else its only active one. With several active contracts the person picks one themselves.
 * (Owner report 2026-12-09: after choosing a project, Team chat and Payments did not open until a contract was opened.)
 */
export function soleContractOf(contracts) {
  if (!Array.isArray(contracts)) return undefined;
  const usable = contracts.filter((contract) => typeof contract?.id === "string" && UUID.test(contract.id));
  if (usable.length === 1) return usable[0].id;
  const active = usable.filter((contract) => contract.state === "Active");
  return active.length === 1 ? active[0].id : undefined;
}
