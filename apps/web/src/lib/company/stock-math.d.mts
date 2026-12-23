import type { StockWork } from "./stock";

export function quantityFrom(raw: string): number | null;
export function overPlan(
  work: StockWork[],
  workItemId: string,
  materialId: string,
  extra: number,
): { planned: number; given: number } | null;
