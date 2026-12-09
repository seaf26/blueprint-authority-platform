import type { OutboxStore } from "./outbox.mjs";

export const OFFLINE_DB: string;
export function idbStore(): OutboxStore;
export const SITE_PAGE_CACHE: "ba-site-page-v1";
export function wipeOfflineData(): Promise<void>;
