import type { OutboxItem } from "@/lib/offline/outbox.mjs";

export type MarkStatus = "present" | "absent" | "leave";
export type MarkDraft = { status: MarkStatus; cameAt: string | null; leftAt: string | null };
export type MarkEntry = MarkDraft & { personId: string; savedOnPhoneAt: string | null; recordVersion: number };

export function clockInEgypt(date: Date): string;
export function dayInEgypt(date: Date): string;
export function shiftMonth(month: string, by: number): string;
export function shiftDay(day: string, by: number): string;
export function leavesNextDay(mark: { cameAt: string | null; leftAt: string | null }): boolean;
export function sameMark(a: MarkDraft | null | undefined, b: MarkDraft | null | undefined): boolean;
export function isComplete(mark: MarkDraft): boolean;
export function rollCallEntries(
  people: readonly { id: string; mark: { recordVersion: number } | null }[],
  drafts: Readonly<Record<string, MarkDraft>>,
): MarkEntry[];
export function mergeEntries(waiting: readonly MarkEntry[], next: readonly MarkEntry[]): MarkEntry[];
export function stampSaved(entries: readonly MarkEntry[], now: Date): MarkEntry[];
export function waitingEntries(items: readonly OutboxItem[], url: string): MarkEntry[];
