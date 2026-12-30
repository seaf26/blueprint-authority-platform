export type StatementCell = string | number | boolean | Date | null | undefined;
export type StatementField = "on" | "description" | "reference" | "out" | "in" | "amount" | "side" | "balance";
export type StatementColumns = Partial<Record<StatementField, number>>;
export type StatementProblem = "date" | "amount" | "none" | "both" | "minus" | "side" | "balance";
export type StatementRow = {
  line: number;
  on: string | null;
  description: string | null;
  reference: string | null;
  amountMinor: number | null;
  balanceMinor: number | null;
  problems: StatementProblem[];
};
export type StatementRead =
  | {
      status: "ready";
      rows: StatementRow[];
      openingMinor: number | null;
      closingMinor: number | null;
      from: string | null;
      to: string | null;
      leftOut: number;
    }
  | { status: "columns" | "empty" | "tooMany" };

export const STATEMENT_FIELDS: readonly StatementField[];
export const STATEMENT_MAX_ROWS: number;
export const STATEMENT_MAX_BYTES: number;
export function readMoney(cell: StatementCell): { minor: number; side: "out" | "in" | null } | null | false;
export function readStatementDay(cell: StatementCell, monthFirst?: boolean): string | null;
export function dateOrder(cells: StatementCell[]): { monthFirst: boolean; sure: boolean };
export function parseCsv(input: string): string[][];
export function readCsv(bytes: Uint8Array): string[][];
export function findColumns(rows: StatementCell[][]): { headerRow: number; columns: StatementColumns };
export function columnChoices(rows: StatementCell[][], headerRow: number): { index: number; title: string | null }[];
export function readStatement(
  rows: StatementCell[][],
  options: { headerRow: number; columns: StatementColumns; monthFirst?: boolean },
): StatementRead;
export function statementGap(
  openingMinor: number | null,
  closingMinor: number | null,
  rows: { amountMinor: number | null }[],
): number | null;
