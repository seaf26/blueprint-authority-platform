export type MyContract = {
  readonly contractId: string;
  readonly projectId: string;
  readonly projectLabel: string;
  readonly state: "Draft" | "Active";
  readonly siteActivation: "Locked" | "Available";
};

export function parseMyContracts(payload: unknown): MyContract[];
