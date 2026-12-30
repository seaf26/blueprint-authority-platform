export type TypedLine = { note: string; counted: string; refused: string };
export type DeliveryLineSum = {
  ready: boolean;
  note: string | null;
  counted: string | null;
  refused: string | null;
  missing: string;
  extra: string;
  good: string;
  tooMuchRefused: boolean;
};
export function isOnTruck(line: TypedLine): boolean;
export function deliveryLine(line: TypedLine, open: string): DeliveryLineSum;
export function sameUnit(a: string, b: string): boolean;
