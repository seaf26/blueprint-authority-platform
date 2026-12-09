export type ProjectReach =
  | { kind: "project" }
  | { kind: "contract"; contractId: string }
  | { kind: "tender"; tenderId: string };

type ReachGrant = {
  permissionIds?: readonly string[];
  scope?: { kind?: string; projectId?: string | null; tenderId?: string | null; contractId?: string | null } | null;
};

export function parseProjectReach(value: unknown): ProjectReach | null;
export function roleReachedFromGrants(
  grants: readonly ReachGrant[] | null | undefined,
  listedProjectIds: Iterable<string>,
): Array<{ projectId: string; reach: ProjectReach }>;
export function projectEntryHref(projectId: string, reach: ProjectReach | undefined, grants?: readonly ReachGrant[]): string;
