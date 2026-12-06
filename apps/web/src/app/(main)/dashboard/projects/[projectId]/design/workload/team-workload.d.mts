export type WorkloadDiscipline = "architectural" | "structural" | "mep" | "low-current" | "civil";
export type WorkloadPerson = {
  id: string;
  name: string;
  roles: string[];
  toAnswer: number;
  majorToAnswer: number;
  toClose: number;
  reviews: number;
  open: number;
  oldestSince: string | null;
  leads: WorkloadDiscipline[];
  disciplines: WorkloadDiscipline[];
};
export type TeamWorkload = {
  projectId: string;
  disciplines: WorkloadDiscipline[];
  people: WorkloadPerson[];
  totals: { people: number; toAnswer: number; toClose: number; reviews: number };
};

export const WORKLOAD_DISCIPLINES: readonly WorkloadDiscipline[];
export function parseTeamWorkload(data: unknown, projectId: string): TeamWorkload | null;
export function waitingDays(since: string | null, now?: number): number | null;
