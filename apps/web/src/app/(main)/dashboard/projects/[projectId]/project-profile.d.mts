export type ProjectType =
  | "residential"
  | "commercial"
  | "mixed-use"
  | "hospitality"
  | "healthcare"
  | "education"
  | "industrial"
  | "infrastructure"
  | "other";
export type ProjectProfile = {
  version: number;
  type: ProjectType | null;
  location: string | null;
  budgetVisible: boolean;
  budget: { minor: number; currency: string } | null;
  siteArea: number | null;
  gfa: number | null;
  canEdit: boolean;
};
export type ProfileRequest = {
  expected_profile_version: number;
  project_type: ProjectType | null;
  location: string | null;
  budget: { amount_minor: number; currency: string } | null;
  site_area_m2: number | null;
  gfa_m2: number | null;
};

export const PROJECT_TYPES: readonly ProjectType[];
export const LOCATION_MAX: number;
export const MAX_AREA_M2: number;
export const MAX_BUDGET_MINOR: number;
export function parseProjectProfile(data: unknown, projectId: string): ProjectProfile | null;
export function parseAreaInput(text: string): number | null | undefined;
export function parseMoneyInput(text: string): number | null | undefined;
export function areaInputValue(value: number | null): string;
export function moneyInputValue(minor: number | null): string;
export function formatArea(value: number, locale: "en" | "ar"): string;
export function formatBudget(minor: number, currency: string, locale: "en" | "ar"): string;
export function profileRequest(
  version: number,
  input: {
    type: ProjectType | "" | null;
    location: string;
    budgetMinor: number | null;
    currency: string;
    siteArea: number | null;
    gfa: number | null;
  },
): ProfileRequest;
