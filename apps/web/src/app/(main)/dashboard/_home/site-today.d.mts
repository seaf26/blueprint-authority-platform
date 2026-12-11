export type SiteTaskKind =
  | "inspectionNew"
  | "inspectionMine"
  | "inspectionToSend"
  | "rfiRoute"
  | "rfiAnswer"
  | "inspectionReturned"
  | "ncrAnswer"
  | "staffTask";

export type SiteTask = {
  readonly kind: SiteTaskKind;
  readonly id: string;
  readonly title: string;
  readonly number: number | null;
  readonly place: string | null;
  readonly href: string;
  readonly due: string | null;
  readonly since?: string | null;
  readonly status: "overdue" | "at-risk" | "in-review" | "pending";
};

export function siteHref(projectId: string, contractId: string, anchor: string): string;

export function consultantSiteTasks(
  input: {
    projectId: string;
    contractId: string;
    accountId: string;
    queue: unknown;
    routing: unknown;
    answers: unknown;
    toSend?: unknown;
  },
  now: number,
): SiteTask[];

export function contractorSiteTasks(
  input: { projectId: string; contractId: string; mine: unknown; ncrs: unknown },
  now: number,
): SiteTask[];

export function staffTaskHref(projectId: string, contractId: string, taskId: string): string;

export function staffSiteTasks(
  input: { projectId: string; contractId: string; staff: unknown },
  now: number,
): SiteTask[];
