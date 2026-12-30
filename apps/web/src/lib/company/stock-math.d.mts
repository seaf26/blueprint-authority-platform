import type { LibraryNeed, PlannedMaterial, StockLow, StockWork } from "./stock";

export function quantityFrom(raw: string): number | null;
export function askSuggestion(
  row: Pick<StockLow, "quantity" | "lowest" | "usedPerDay" | "onRoad" | "others">,
  available: number | null,
): number | null;
export function overPlan(
  work: StockWork[],
  workItemId: string,
  materialId: string,
  extra: number,
): { planned: number; given: number } | null;
export function linkSuggestion(
  need: Pick<LibraryNeed, "name" | "unitKey">,
  materials: PlannedMaterial[],
): string | null;
