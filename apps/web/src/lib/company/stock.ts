/**
 * A contractor company's own stores (specs 366, 372, 380 and 381): what the Stock pages receive, and how they send. Quantities only,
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
    balances: {
      storeId: string;
      quantity: number | null;
      /** Being counted by this person: the server keeps the quantity to itself. */
      hidden: boolean;
      needsCount: boolean;
      /** Below the lowest level its Storekeeper set. */
      low: boolean;
      onRoad: number;
      onHold: number;
    }[];
  })[];
  places: StockPlace[];
  settings: { lossLimitPct: number | null; recordVersion: number };
  can: { openStores: boolean; setLimit: boolean; editMaterials: boolean };
};
export type StoreMaterial = StockMaterial & {
  quantity: number | null;
  needsCount: boolean;
  /** Something is there, or should be: it belongs on the count sheet. */
  held: boolean;
  canCount: boolean;
  counted: boolean;
  /** The Storekeeper is warned below this. */
  lowest: { quantity: number; recordVersion: number } | null;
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
  /** Given and not sent back. */
  given: number;
  broken: number;
  /** What can still come back, or be recorded as broken there. */
  atWork: number;
  suggested: number | null;
  /** The planned quantity comes from the figures linked to this BOQ item, not from one typed by hand. */
  linked: boolean;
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
  | "stock-settle"
  | "stock-move-arrive"
  | "stock-move-settle"
  | "stock-move-director"
  | "stock-count-explain"
  | "stock-count-approve"
  | "stock-count-again"
  | "stock-waste-photo"
  | "stock-waste-approve"
  | "stock-request-asked"
  | "stock-request-declined"
  | "stock-use-asked"
  | "stock-use-answered";
export type StockOtherStore = { id: string; name: string; kind: "main" | "site"; projectLabel: string | null };
export type StockReturn = {
  id: string;
  number: number;
  materialId: string;
  itemCode: string;
  state: "in-store" | "taken-back";
  quantity: number;
  returnedBy: string | null;
  returnedAt: string | null;
  savedOnSiteAt: string | null;
  takenBackReason: string | null;
  recordVersion: number;
  can: { takeBack: boolean };
};
export type StockMoveOutcome = "lost" | "sender" | "receiver";
export type StockMove = {
  id: string;
  number: number;
  direction: "out" | "in";
  from: StockOtherStore;
  to: StockOtherStore;
  materialId: string;
  state: "on-road" | "received" | "difference" | "director" | "settled" | "taken-back";
  sentQuantity: number;
  arrivedQuantity: number | null;
  carrier: string | null;
  sentBy: string | null;
  sentAt: string | null;
  receivedBy: string | null;
  receivedAt: string | null;
  savedOnSiteAt: string | null;
  outcome: StockMoveOutcome | null;
  settleReason: string | null;
  settledBy: string | null;
  approvedBy: string | null;
  sentBackReason: string | null;
  takenBackReason: string | null;
  waitsFor: "keeper" | "manager" | "director" | null;
  recordVersion: number;
  can: { receive: boolean; settle: boolean; decide: boolean; takeBack: boolean };
};
type StockApproval = {
  waitsFor: "manager" | "director" | null;
  needsDirector: boolean;
  managerApprovedBy: string | null;
  directorApprovedBy: string | null;
  closedBy: string | null;
  closedAt: string | null;
  closedReason: string | null;
  recordVersion: number;
};
export type StockCountLine = {
  materialId: string;
  appQuantity: number;
  countedQuantity: number;
  wasteWaiting: number;
  movedWhileCounting: boolean;
};
export type StockStocktake = StockApproval & {
  id: string;
  number: number;
  state: "counting" | "explain" | "waiting" | "approved" | "recount" | "cancelled";
  countedBy: string | null;
  startedAt: string | null;
  countedAt: string | null;
  savedOnSiteAt: string | null;
  reason: string | null;
  leftOut: string[];
  lines: StockCountLine[];
  can: { count: boolean; explain: boolean; approve: boolean; askAgain: boolean; cancel: boolean };
};
export type StockWaste = StockApproval & {
  id: string;
  number: number;
  place: "store" | "work";
  materialId: string;
  itemCode: string | null;
  workArea: string | null;
  state: "waiting" | "approved" | "refused" | "taken-back";
  quantity: number;
  reason: string;
  hasPhoto: boolean;
  recordedBy: string | null;
  recordedAt: string | null;
  savedOnSiteAt: string | null;
  can: { photo: boolean; approve: boolean; refuse: boolean; takeBack: boolean };
};
export type StockLow = {
  materialId: string;
  quantity: number;
  lowest: number;
  /** Null, with the reason in useUnknown, when the last 14 days say too little. */
  usedPerDay: number | null;
  daysLeft: number | null;
  useUnknown: "new" | "little" | null;
  onRoad: number;
  /** The company's other open stores that hold it. Empty for people who may not ask them. */
  others: (StockOtherStore & {
    quantity: number | null;
    low: boolean;
    asked: { id: string; quantity: number } | null;
  })[];
};
export type StockUseBy = {
  id: string;
  materialId: string;
  useBy: string;
  daysLeft: number;
  near: boolean;
  receiptNumber: number | null;
  recordVersion: number;
  can: { close: boolean };
};
export type StockMoveRequest = {
  id: string;
  number: number;
  /** mine: this store asked. theirs: this store was asked. */
  direction: "mine" | "theirs";
  from: StockOtherStore;
  to: StockOtherStore;
  materialId: string;
  state: "asked" | "sent" | "declined" | "cancelled";
  quantity: number;
  askedBy: string | null;
  askedAt: string | null;
  answeredBy: string | null;
  answeredAt: string | null;
  declinedReason: string | null;
  recordVersion: number;
  can: { send: boolean; decline: boolean; cancel: boolean };
};
/** Why more was used than planned: asked by the Site Manager or the Director, answered by the Site Engineer. */
export type StockUseQuestion = {
  id: string;
  number: number;
  state: "asked" | "answered";
  itemCode: string;
  materialId: string;
  notExplained: number;
  askedBy: string | null;
  askedAt: string;
  answer: string | null;
  answeredBy: string | null;
  answeredAt: string | null;
  recordVersion: number;
  can: { answer: boolean; withdraw: boolean };
};
export type StorePage = {
  store: StockStore;
  materials: StoreMaterial[];
  receipts: StockReceipt[];
  issues: StockIssue[];
  work: StockWork[];
  waitingOnMe: { id: string; code: StockWaitingCode; number: number; at: string }[];
  returns: StockReturn[];
  moves: StockMove[];
  stocktakes: StockStocktake[];
  waste: StockWaste[];
  /** The company's other open stores, for the Storekeeper who sends material. */
  destinations: StockOtherStore[];
  /** Above this share of a loss the Contractor Director approves too. Null: always. */
  lossLimitPct: number | null;
  /** This person is counting the store, so the server sends no quantity. */
  balancesHidden: boolean;
  low: StockLow[];
  useBy: StockUseBy[];
  moveRequests: StockMoveRequest[];
  canAskStores: boolean;
  useQuestions: StockUseQuestion[];
  canSeePlan: boolean;
};
/** Spec 381: planned against used on one contract. Two units with the same key are the same unit. */
export type PlannedMaterial = Pick<StockMaterial, "id" | "nameAr" | "nameEn" | "unit" | "active"> & {
  unitKey: string | null;
};
export type LibraryNeed = { name: string; unit: string; unitKey: string | null; quantity: number; wastePct: number };
export type LibraryItem = {
  id: string;
  code: string;
  name: string;
  unit: string;
  unitKey: string | null;
  recordVersion: number;
  materials: LibraryNeed[];
};
export type PlannedLink = {
  rateCode: string;
  rateName: string;
  by: string | null;
  at: string;
  recordVersion: number;
  materials: {
    name: string;
    libraryUnit: string;
    libraryQuantity: number;
    wastePct: number;
    /** Library units in one store unit (50 kg in a bag); null when the units are the same. */
    holds: number | null;
    /** Null: not kept in a store. */
    materialId: string | null;
    perUnit: number;
  }[];
};
export type PlannedUse = {
  materialId: string;
  inLink: boolean;
  /** Null with no link or nothing built yet: then there is nothing to compare. */
  planned: number | null;
  used: number;
  difference: number | null;
  broken: number;
  notExplained: number | null;
};
export type PlannedItem = {
  id: string;
  code: string;
  description: string;
  unit: string | null;
  unitKey: string | null;
  quantity: number | null;
  /** Null until an issued daily report names this item. */
  built: number | null;
  otherUnitLines: number;
  accepted: number;
  link: PlannedLink | null;
  uses: PlannedUse[];
};
export type PlannedPage = {
  contract: { id: string; projectId: string; projectLabel: string };
  storeId: string | null;
  items: PlannedItem[];
  materials: PlannedMaterial[];
  library: LibraryItem[];
  questions: StockUseQuestion[];
  can: { link: boolean; read: boolean; ask: boolean };
};
export type PlannedContract = { id: string; projectId: string; projectLabel: string };

export type StockMovement = {
  id: number;
  kind:
    | "opening"
    | "receipt"
    | "issue"
    | "return"
    | "move-out"
    | "move-in"
    | "move-fix"
    | "count"
    | "waste"
    | "take-back";
  quantity: number;
  balanceAfter: number;
  receiptNumber: number | null;
  issueNumber: number | null;
  returnNumber: number | null;
  moveNumber: number | null;
  wasteNumber: number | null;
  countNumber: number | null;
  otherStore: string | null;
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

export { askSuggestion, linkSuggestion, overPlan, quantityFrom } from "./stock-math.mjs";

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
