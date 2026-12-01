export type BoqLineInput = {
  item_code: string;
  description: string;
  discipline: string;
  unit: string | null;
  quantity: string;
  unit_rate_minor: number;
  location: string | null;
};

export function parseCsv(text: string): string[][];
export function toMinorUnits(value: string): number | null;
export function parseBoqCsv(text: string): { ok: true; items: BoqLineInput[] } | { ok: false; line: number; reason: string };
