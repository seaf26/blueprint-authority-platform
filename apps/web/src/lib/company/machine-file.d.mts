export type Cell = string | number | boolean | Date | null | undefined;
export type Columns = { code: number; day: number; time: number; secondTime: number; name: number };
export type DayOrder = "dmy" | "mdy";
export type MachineDay = { code: string; day: string; cameAt: string; leftAt: string | null };
export type MachinePerson = { code: string; name: string | null; days: number };

export function plainDigits(text: unknown): string;
export function decodeText(bytes: Uint8Array): string;
export function parseText(text: string): string[][];
export function readDay(cell: Cell, order?: DayOrder): string | null;
export function readTime(cell: Cell): string | null;
export function readCode(cell: Cell): string | null;
export function dayOrder(rows: readonly (readonly Cell[])[], column: number): { order: DayOrder; sure: boolean };
export function guessColumns(rows: readonly (readonly Cell[])[]): Columns;
export function readDays(
  rows: readonly (readonly Cell[])[],
  columns: Columns,
  order?: DayOrder,
): { days: MachineDay[]; people: MachinePerson[]; unread: number };
