export type SiteGateId = "signedContract" | "siteHandover";
export type GateState = "complete" | "current" | "upcoming" | "unknown";
export type ContractGates = Record<SiteGateId | "baselineProgramme", GateState>;
export type ContractPhase = "signing" | "handover" | "siteOpen" | "siteOpenProgrammeApproved";
export type SigningRole = "owner-ceo" | "contractor-director";
export type HandoverRole = "owner-project-manager" | "contractor-site-manager" | "execution-resident-engineer";

export const SITE_GATES: readonly SiteGateId[];
export const SIGNING_ROLES: readonly SigningRole[];
export const HANDOVER_ROLES: readonly HandoverRole[];

export function contractGates(
  contract: { state: "Draft" | "Active"; programmeStatus: string; siteActivation: "Locked" | "Available" } | null,
  draft: { state: "Draft" | "Active" } | null,
): ContractGates;

export function contractPhase(gates: ContractGates): ContractPhase | null;

export function passedGates(gates: ContractGates): { passed: number; known: number };

export function contractSignatures(
  draft: { signatures: ReadonlyArray<{ role: string; matches_current_content: boolean; confirmed_at: string }> } | null,
): Record<SigningRole, string | null>;

export function handoverSignatures(
  handover: { signatures: ReadonlyArray<{ roleId: string; recordedAt: string }> } | null,
): { byRole: Record<HandoverRole, string | null>; signed: number; total: number };
