import type { OrderVersion, PurchaseOrder } from "./purchase-orders";

export type OrderStage =
  | "to-send"
  | "waiting-director"
  | "sent-back"
  | "sent"
  | "part"
  | "late"
  | "complete"
  | "closed"
  | "cancelled";
export type OrderGroup = "act" | "coming" | "done" | "cancelled";
export function orderStage(order: PurchaseOrder, today: string): OrderStage;
export function orderGroup(order: PurchaseOrder, today: string): OrderGroup;
export function orderQuantity(text: string): string | null;
export function orderTotal(
  lines: readonly { quantity: string | null; unitPriceMinor: number | null }[],
  deliveryMinor: number | null,
): number | null;
export function vatShape(version: Pick<OrderVersion, "vat" | "deliveryMinor">): "not-set" | "one" | "two";
export function percentInput(text: string): string | null | undefined;
export function percentText(percent: string, locale: string): string;
export function percentText(percent: string | null, locale: string): string | null;
