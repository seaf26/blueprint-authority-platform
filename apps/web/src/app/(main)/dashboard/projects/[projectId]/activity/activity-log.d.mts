export type ActivityPhase = "project" | "design" | "tender" | "contract" | "site" | "payments";
export type ActivityViewerSide = "owner" | "participant";

export type ActivityItem = {
  id: string;
  phase: ActivityPhase;
  action: string;
  occurredAt: string;
  actorLabel: string | null;
  companyLabel: string | null;
  side: "owner" | "other";
  recordId: string | null;
  contractId: string | null;
};

export type ActivityLog = {
  projectId: string;
  viewerSide: ActivityViewerSide;
  items: ActivityItem[];
  nextCursor: string | null;
};

export type ActivityQuery = { phase: ActivityPhase | null; before: string | null };

export declare const ACTIVITY_PHASES: readonly ActivityPhase[];
export declare const ACTIVITY_ACTION_KEYS: readonly string[];
export declare function parseActivityItem(value: unknown): ActivityItem | null;
export declare function parseActivityLog(value: unknown): ActivityLog | null;
export declare function activityQuery(searchParams: Record<string, string | string[] | undefined>): ActivityQuery;
export declare function activityLogHref(
  projectId: string,
  query?: { phase?: ActivityPhase | null; before?: string | null },
): string;
export declare function activityApiPath(projectId: string, query: ActivityQuery): string;
export declare function activityActionKey(action: string): string | null;
export type ActivityLinkAccess = { canOpenTransmittals: boolean };
export declare function activityRecordHref(
  projectId: string,
  item: ActivityItem,
  links?: ActivityLinkAccess,
): string | null;
export declare function groupActivityByDay(
  items: ActivityItem[],
  timeZone: string,
): { day: string; items: ActivityItem[] }[];
