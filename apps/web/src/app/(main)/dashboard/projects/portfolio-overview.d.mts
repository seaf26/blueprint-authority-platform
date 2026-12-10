import type { ProjectContract, ProjectDesignTenderReadiness } from "@/server/auth/dashboard-data.mjs";

export type DesignDiscipline = "architectural" | "structural" | "mep" | "low-current" | "civil";
export type DisciplineFreezeState = "frozen" | "stale" | "blocked" | "draft" | "none";
export type ProjectStage = "design" | "tenderReady" | "contractDraft" | "contractActive" | "siteActive";

export const DESIGN_DISCIPLINES: readonly DesignDiscipline[];

export function disciplineFreezeState(
  readiness: Pick<ProjectDesignTenderReadiness, "blockers" | "packages">,
  discipline: DesignDiscipline,
): DisciplineFreezeState;

export function openFreezeBlockers(readiness: Pick<ProjectDesignTenderReadiness, "blockers">): number;

export function projectStage(
  readiness: Pick<ProjectDesignTenderReadiness, "ready"> | null,
  contracts: readonly Pick<ProjectContract, "state" | "siteActivation">[] | null,
): ProjectStage;

export function knownProjectStage(
  readinessResult: ({ status: "ready" } & Pick<ProjectDesignTenderReadiness, "ready">) | { status: string } | null,
  contractsResult:
    | { status: "ready"; contracts: readonly Pick<ProjectContract, "state" | "siteActivation">[] }
    | { status: string }
    | null,
  ownerView: boolean,
): ProjectStage | null;

export function portfolioTotals(
  rows: ReadonlyArray<{
    readiness: Pick<ProjectDesignTenderReadiness, "blockers" | "packages"> | null;
    contracts: readonly Pick<ProjectContract, "state" | "siteActivation">[] | null;
  }>,
): { frozen: number; disciplines: number; activeContracts: number; sitesActive: number };
