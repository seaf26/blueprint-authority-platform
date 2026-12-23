/**
 * A contractor company's own stores (spec 366): what the Stock pages receive, and how they send. Quantities only,
 * never a price. The API decides who may see a store and checks every value; the checks here only help while typing.
 */
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

export type StockStore = {
  id: string;
  kind: "main" | "site";
  name: string;
  location: string | null;
  active: boolean;
  projectId: string | null;
  projectLabel: string | null;
  contractId: string | null;
  keepers: string[];
  recordVersion: number;
  can: { keep: boolean; ask: boolean; plan: boolean; change: boolean };
};
export type StockMaterial = {
  id: string;
  nameAr: string | null;
  nameEn: string | null;
  unit: string;
  active: boolean;
  recordVersion: number;
};
export type StockPlace = { kind: "main" | "site"; contractId: string | null; projectLabel: string | null };
export type StockOverview = {
  stores: (StockStore & { waitingOnMe: number })[];
  materials: (StockMaterial & {
    balances: { storeId: string; quantity: number | null; needsCount: boolean; onHold: number }[];
  })[];
  places: StockPlace[];
  can: { openStores: boolean; editMaterials: boolean };
};
export type StoreMaterial = StockMaterial & {
  quantity: number | null;
  needsCount: boolean;
  canCount: boolean;
  counted: boolean;
};
export type StockReceipt = {
  id: string;
  number: number;
  materialId: string;
  state: "on-hold" | "in-store" | "refused" | "taken-back";
  noteNumber: string | null;
  supplier: string | null;
  noteQuantity: number;
  countedQuantity: number;
  refusedQuantity: number;
  refusedReason: string | null;
  goodQuantity: number;
  direct: boolean;
  hasPhoto: boolean;
  receivedBy: string | null;
  receivedAt: string | null;
  savedOnSiteAt: string | null;
  takenBackReason: string | null;
  inspection: "not-sent" | "waiting" | "accepted" | "refused" | null;
  recordVersion: number;
  formId: string | null;
  can: { inspect: boolean; settle: boolean; takeBack: boolean; photo: boolean };
};
export type StockIssue = {
  id: string;
  number: number;
  materialId: string;
  workItemId: string;
  itemCode: string;
  workArea: string | null;
  state: "asked" | "handed-over" | "confirmed" | "questioned" | "cancelled" | "taken-back";
  askedQuantity: number | null;
  quantity: number | null;
  overPlan: boolean;
  overPlanReason: string | null;
  askedBy: string | null;
  askedAt: string | null;
  handedBy: string | null;
  handedAt: string | null;
  confirmedBy: string | null;
  confirmedAt: string | null;
  questionReason: string | null;
  takenBackReason: string | null;
  savedOnSiteAt: string | null;
  /** The delivery that went straight to the work with this hand-over; it is undone there. */
  delivery: { id: string; number: number } | null;
  recordVersion: number;
  can: { handOver: boolean; confirm: boolean; cancel: boolean; takeBack: boolean };
};
export type StockUse = {
  materialId: string;
  planned: number | null;
  planVersion: number;
  given: number;
  suggested: number | null;
};
export type StockWork = {
  id: string;
  code: string;
  description: string;
  unit: string | null;
  quantity: number | null;
  uses: StockUse[];
};
export type StockWaitingCode =
  | "stock-asked"
  | "stock-confirm"
  | "stock-questioned"
  | "stock-over-plan"
  | "stock-inspect"
  | "stock-settle";
export type StorePage = {
  store: StockStore;
  materials: StoreMaterial[];
  receipts: StockReceipt[];
  issues: StockIssue[];
  work: StockWork[];
  waitingOnMe: { id: string; code: StockWaitingCode; number: number; at: string }[];
};
export type StockMovement = {
  id: number;
  kind: "opening" | "receipt" | "issue" | "take-back";
  quantity: number;
  balanceAfter: number;
  receiptNumber: number | null;
  issueNumber: number | null;
  itemCode: string | null;
  reason: string | null;
  by: string | null;
  at: string;
};

export const STOCK_TIME_ZONE = "Africa/Cairo";

export const materialName = (material: Pick<StockMaterial, "nameAr" | "nameEn">, locale: DashboardLocale) =>
  (locale === "ar" ? (material.nameAr ?? material.nameEn) : (material.nameEn ?? material.nameAr)) ?? "";

export const amount = (value: number | null, locale: DashboardLocale) =>
  value === null
    ? "—"
    : value.toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", { maximumFractionDigits: 3 }).replace("-", "\u2212");

export { overPlan, quantityFrom } from "./stock-math.mjs";

export type Sent<T> = { status: "saved"; data: T } | { status: "refused"; code: string | null } | { status: "offline" };

/** Sends one stock command. "offline" only when nothing answered, so the caller may keep it on the phone. */
export async function sendStock<T = { id: string; recordVersion: number }>(
  path: string,
  method: "POST" | "PUT",
  body: Record<string, unknown> | FormData,
): Promise<Sent<T>> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return { status: "offline" };
  let response: Response;
  try {
    response = await fetch(`/api/company/stock${path}`, {
      method,
      credentials: "same-origin",
      headers: {
        "X-CSRF-Token": csrfToken() ?? "",
        ...(body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      },
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch {
    return { status: "offline" };
  }
  const payload = (await response.json().catch(() => null)) as { code?: string; data?: T } | null;
  if (response.ok && payload?.data) return { status: "saved", data: payload.data };
  return { status: "refused", code: payload?.code ?? null };
}
