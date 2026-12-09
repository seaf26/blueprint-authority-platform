export const OFFLINE_DAYS: number;

/** A value taken from an earlier step's answer, e.g. `{ $step: 0, $path: "data.fileVersionId" }`. */
export type StepRef = { $step: number; $path: string };
export type FormValue = string | number | StepRef | { blob: Blob; filename?: string };

export type OutboxStepInput = {
  url: string;
  method?: "POST" | "PUT";
  headers?: Record<string, string>;
  json?: unknown;
  form?: Array<[string, FormValue]>;
  idempotencyKey?: string | null;
  /** Non-2xx answers that still count as done for this step. */
  acceptStatuses?: number[];
};

export type OutboxStep = Required<Omit<OutboxStepInput, "json" | "form">> & {
  json?: unknown;
  form?: Array<[string, FormValue]>;
  done: boolean;
  answer: unknown;
};

export type OutboxStatus = "waiting" | "needs-sign-in" | "refused" | "sent";

export type OutboxReason =
  | { kind: "offline" }
  | { kind: "server"; httpStatus: number }
  | { kind: "sign-in"; httpStatus: 401 }
  | { kind: "refused"; httpStatus: number; code: string | null; message: string | null };

export type OutboxItem = {
  id: string;
  kind: string;
  contractId: string | null;
  label: string;
  /** The phone's time when saved: shown as "saved on site at", never used for deadlines or access. */
  savedAt: string;
  status: OutboxStatus;
  attempts: number;
  nextAttemptAt: string;
  reason: OutboxReason | null;
  steps: OutboxStep[];
  sentAt?: string;
};

export type OutboxStore = {
  all(): Promise<OutboxItem[]>;
  put(item: OutboxItem): Promise<void>;
  delete(id: string): Promise<void>;
  getMeta(key: string): Promise<unknown>;
  setMeta(key: string, value: unknown): Promise<void>;
  clear(): Promise<void>;
};

type Clock = () => Date;
type Send = { fetch: typeof fetch; csrf: () => string | null; now: Clock };

export function createItem(input: {
  id: string;
  kind: string;
  contractId?: string | null;
  label?: string;
  steps: OutboxStepInput[];
  now: Date;
}): OutboxItem;
export function resolveRefs<T>(value: T, steps: OutboxStep[]): unknown;
export function sendItem(item: OutboxItem, deps: Send): Promise<OutboxItem>;
export function runOutbox(deps: Send & { store: OutboxStore }): Promise<{
  sent: OutboxItem[];
  refused: OutboxItem[];
  waiting: OutboxItem[];
  needsSignIn: boolean;
}>;
export function markSynced(store: OutboxStore, at: Date): Promise<void>;
export function enforceExpiry(deps: { store: OutboxStore; now: Clock; wipe: () => Promise<void> }): Promise<boolean>;
export function daysUntilWipe(deps: { store: OutboxStore; now: Clock }): Promise<number | null>;
export function memoryStore(): OutboxStore;
