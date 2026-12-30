import "server-only";

import { NextResponse } from "next/server";

import { type FieldSpec, isOneOf, isUuid } from "@/server/onboarding/route-helpers";

/** Shapes of the stock commands (specs 366, 372, 380 and 381). The API decides on limits, roles and stock; these only drop odd bodies. */
const quantity = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0;
const flag = (value: unknown) => typeof value === "boolean";
const version = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
const text = (max: number) => (value: unknown) => value === null || (typeof value === "string" && value.length <= max);
const orNull = (check: (value: unknown) => boolean) => (value: unknown) => value === null || check(value);
/** Left out by an older page and by work a phone kept before this field existed. */
const useBy = {
  check: orNull((value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)),
  optional: true,
};
const direct = (value: unknown) =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).sort().join() === "issueId,reason,workArea,workItemId";

const countLines = (value: unknown) =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= 500 &&
  value.every(
    (line) =>
      typeof line === "object" &&
      line !== null &&
      Object.keys(line).sort().join() === "materialId,quantity" &&
      isUuid(line.materialId) &&
      quantity(line.quantity),
  );

/** One line for each material of the library item, in its order: the store material, and how much one store unit holds. */
const linkedMaterials = (value: unknown) =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= 100 &&
  value.every(
    (line) =>
      typeof line === "object" &&
      line !== null &&
      Object.keys(line).sort().join() === "holds,materialId" &&
      (line.materialId === null || isUuid(line.materialId)) &&
      (line.holds === null || quantity(line.holds)),
  );

const MATERIAL: FieldSpec = {
  nameAr: { check: text(160) },
  nameEn: { check: text(160) },
  unit: { check: text(20) },
  active: { check: flag },
};

export const STOCK_FIELDS = {
  openStore: {
    kind: { check: isOneOf(["main", "site"]) },
    contractId: { check: orNull(isUuid) },
    name: { check: text(120) },
    location: { check: text(200) },
  },
  changeStore: {
    name: { check: text(120) },
    location: { check: text(200) },
    active: { check: flag },
    recordVersion: { check: version },
  },
  addMaterial: MATERIAL,
  changeMaterial: { ...MATERIAL, recordVersion: { check: version } },
  counts: { id: { check: isUuid }, materialId: { check: isUuid }, quantity: { check: quantity } },
  plans: {
    workItemId: { check: isUuid },
    materialId: { check: isUuid },
    quantity: { check: orNull(quantity) },
    recordVersion: { check: version },
  },
  receipts: {
    id: { check: isUuid },
    materialId: { check: isUuid },
    noteNumber: { check: text(60) },
    supplier: { check: text(160) },
    noteQuantity: { check: quantity },
    countedQuantity: { check: quantity },
    refusedQuantity: { check: quantity },
    refusedReason: { check: text(300) },
    needsInspection: { check: flag },
    direct: { check: orNull(direct) },
    savedOnSiteAt: { check: text(40) },
    useBy,
  },
  issues: {
    id: { check: isUuid },
    mode: { check: isOneOf(["ask", "give"]) },
    materialId: { check: isUuid },
    workItemId: { check: isUuid },
    workArea: { check: text(160) },
    quantity: { check: quantity },
    reason: { check: text(300) },
    savedOnSiteAt: { check: text(40) },
  },
  limit: { lossLimitPct: { check: orNull(quantity) }, recordVersion: { check: version } },
  returns: {
    id: { check: isUuid },
    materialId: { check: isUuid },
    workItemId: { check: isUuid },
    quantity: { check: quantity },
    savedOnSiteAt: { check: text(40) },
  },
  moves: {
    id: { check: isUuid },
    toStoreId: { check: isUuid },
    materialId: { check: isUuid },
    quantity: { check: quantity },
    carrier: { check: text(160) },
    savedOnSiteAt: { check: text(40) },
    requestId: { check: orNull(isUuid), optional: true },
  },
  stocktakes: { id: { check: isUuid } },
  levels: { materialId: { check: isUuid }, quantity: { check: orNull(quantity) }, recordVersion: { check: version } },
  "use-by-dates": { id: { check: isUuid }, materialId: { check: isUuid }, useBy: { check: useBy.check } },
  "move-requests": {
    id: { check: isUuid },
    fromStoreId: { check: isUuid },
    materialId: { check: isUuid },
    quantity: { check: quantity },
  },
  "use-questions": { id: { check: isUuid }, workItemId: { check: isUuid }, materialId: { check: isUuid } },
  links: {
    workItemId: { check: isUuid },
    rateItemId: { check: isUuid },
    rateItemVersion: { check: version },
    materials: { check: linkedMaterials },
    recordVersion: { check: version },
  },
  waste: {
    id: { check: isUuid },
    place: { check: isOneOf(["store", "work"]) },
    materialId: { check: isUuid },
    workItemId: { check: orNull(isUuid) },
    workArea: { check: text(160) },
    quantity: { check: quantity },
    reason: { check: text(300) },
    savedOnSiteAt: { check: text(40) },
  },
} satisfies Record<string, FieldSpec>;

/** What the pages may write in one store: the last part of the address, the same as the API's. */
export const STORE_ENTRIES = [
  "counts",
  "receipts",
  "issues",
  "returns",
  "moves",
  "stocktakes",
  "waste",
  "use-by-dates",
  "move-requests",
  "use-questions",
] as const;
/** What a store page sets and may set again. */
export const STORE_SETTINGS = ["plans", "levels"] as const;

const RECORD_VERSION: FieldSpec = { recordVersion: { check: version } };
const WITH_REASON: FieldSpec = { ...RECORD_VERSION, reason: { check: text(300) } };

export const RECEIPT_STEPS: Readonly<Record<string, FieldSpec>> = {
  inspect: RECORD_VERSION,
  settle: RECORD_VERSION,
  "take-back": WITH_REASON,
};
export const ISSUE_STEPS: Readonly<Record<string, FieldSpec>> = {
  "hand-over": {
    ...WITH_REASON,
    commandId: { check: isUuid },
    quantity: { check: quantity },
    savedOnSiteAt: { check: text(40) },
  },
  confirm: { ...WITH_REASON, received: { check: flag } },
  cancel: RECORD_VERSION,
  "take-back": WITH_REASON,
};

/** Specs 372, 380 and 381: the steps of a return, a move, a count, waste, a use-by date, a request between stores and a question about use, by the name of the list they belong to. */
export const CONTROL_STEPS: Readonly<Record<string, Readonly<Record<string, FieldSpec>>>> = {
  returns: { "take-back": WITH_REASON },
  moves: {
    receive: {
      ...RECORD_VERSION,
      commandId: { check: isUuid },
      quantity: { check: quantity },
      savedOnSiteAt: { check: text(40) },
      useBy,
    },
    settle: { ...WITH_REASON, outcome: { check: isOneOf(["lost", "sender", "receiver"]) } },
    approve: RECORD_VERSION,
    reopen: WITH_REASON,
    "take-back": WITH_REASON,
  },
  stocktakes: {
    submit: {
      ...RECORD_VERSION,
      commandId: { check: isUuid },
      lines: { check: countLines },
      savedOnSiteAt: { check: text(40) },
    },
    explain: WITH_REASON,
    approve: RECORD_VERSION,
    recount: WITH_REASON,
    cancel: RECORD_VERSION,
  },
  waste: { approve: RECORD_VERSION, refuse: WITH_REASON, "take-back": WITH_REASON },
  "use-by-dates": { close: RECORD_VERSION },
  "move-requests": { decline: WITH_REASON, cancel: RECORD_VERSION },
  "use-questions": { answer: { ...RECORD_VERSION, answer: { check: text(300) } }, withdraw: RECORD_VERSION },
};

export const stockNotFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
