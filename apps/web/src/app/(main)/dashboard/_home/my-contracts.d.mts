export type MyContract = {
  readonly contractId: string;
  readonly projectId: string;
  readonly projectLabel: string;
  /** The project's time zone, or null when it is not set. */
  readonly projectTimeZone: string | null;
  readonly state: "Draft" | "Active";
  readonly siteActivation: "Locked" | "Available";
};

export function parseMyContracts(payload: unknown): MyContract[];
