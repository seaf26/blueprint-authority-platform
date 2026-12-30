import type { AccountingFile, CertificateParts } from "./accounting";

export function minorFrom(text: string): number | null;
export function partsTotal(parts: CertificateParts): number;
export function billPayable(lines: number[], vatMinor: number, deductionMinor: number): number;
export function pounds(minor: number): number;
export function fileRows(
  file: AccountingFile,
  locale: "en" | "ar",
  kinds: Record<string, string>,
): (string | number | null)[][];
