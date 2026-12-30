import type { OvertimeEntry, OvertimeStage, PerPeriod } from "./overtime";

export function endsNextDay(from: string, to: string): boolean;
export function overtimeMinutes(from: string, to: string): number;
export function readHours(text: string): number | null;
export function writeHours(minutes: number | null): string;
export function readWhole(text: string): number | null;
export function limitLines(
  used: PerPeriod<number>,
  minutes: number,
  most: PerPeriod<number | null>,
): { period: keyof PerPeriod<number>; total: number; most: number; passes: boolean }[];
export function stageOf(entry: Pick<OvertimeEntry, "state" | "hours">): OvertimeStage;
