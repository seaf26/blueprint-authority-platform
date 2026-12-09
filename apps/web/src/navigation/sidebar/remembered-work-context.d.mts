export interface RememberedWorkContext {
  projectId?: string;
  contractId?: string;
}

export const REMEMBERED_WORK_CONTEXT_COOKIE: "ba_work_context";
export const REMEMBERED_WORK_CONTEXT_MAX_AGE: number;
export function parseRememberedWorkContext(
  value: string | undefined,
  accountId: string,
  permittedProjectIds: readonly string[] | null,
): RememberedWorkContext;
export function serializeRememberedWorkContext(accountId: string, context: RememberedWorkContext): string;
export function rememberWorkContext(
  remembered: RememberedWorkContext,
  fromAddress: RememberedWorkContext,
): RememberedWorkContext;
export function soleContractOf(
  contracts: ReadonlyArray<{ id: string; state?: string }> | null | undefined,
): string | undefined;
