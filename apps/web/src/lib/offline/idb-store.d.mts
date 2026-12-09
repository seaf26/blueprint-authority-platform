import type { OutboxStore } from "./outbox.mjs";

export const OFFLINE_DB: string;
export function idbStore(): OutboxStore;
export function wipeOfflineData(): Promise<void>;
