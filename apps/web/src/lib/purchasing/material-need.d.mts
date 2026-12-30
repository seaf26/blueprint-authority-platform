export function quantityInput(text: string): string | null;
export function thousandths(quantity: string): number;
export function materialKey(material: string, unit: string): string;
export function checkNeed(
  workItem:
    | {
        materials: readonly { name: string; unit: string; need: string }[] | null;
        askedBefore: readonly { name: string; unit: string; quantity: string }[];
      }
    | null
    | undefined,
  lines: readonly { material: string; unit: string; quantity: string }[],
): { known: boolean; over: boolean; unlisted: string[] };
