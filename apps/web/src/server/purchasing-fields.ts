import "server-only";

import type { FieldSpec } from "@/server/onboarding/route-helpers";
import { isListOf, isOneOf, isText, isUuid } from "@/server/onboarding/route-helpers";

/** Body checks shared by the Purchasing routes (spec 364). The API checks everything again and decides. */

export const isVersion = (min: number) => (value: unknown) => Number.isInteger(value) && (value as number) >= min;
export const isNote = (max: number) => (value: unknown) =>
  value === null || (typeof value === "string" && value.length <= max);

const isLine = (value: unknown) => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const { material, detail, unit, quantity, ...rest } = value as Record<string, unknown>;
  return (
    Object.keys(rest).length === 0 &&
    isText(160)(material) &&
    isNote(200)(detail) &&
    isText(20)(unit) &&
    typeof quantity === "string" &&
    /^\d{1,9}(\.\d{1,3})?$/.test(quantity)
  );
};

export const materialRequestFields: FieldSpec = {
  workItemId: { check: isUuid },
  neededBy: { check: (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) },
  place: { check: isText(200) },
  note: { check: isNote(1000) },
  overNeedReason: { check: isNote(1000) },
  lines: { check: isListOf(isLine, 1, 20) },
};

const isPlainObject = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);

export const supplierFields: FieldSpec = {
  supplier: { check: isPlainObject },
  recordVersion: { check: isVersion(0) },
};

export const rulesFields: FieldSpec = {
  rules: { check: isPlainObject },
  recordVersion: { check: isVersion(0) },
};

const isDay = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

export const askFields: FieldSpec = {
  priceRequestId: { check: isUuid },
  materialRequestId: { check: isUuid },
  lineIds: { check: isListOf(isUuid, 1, 20) },
  supplierIds: { check: isListOf(isUuid, 1, 10) },
  answerBy: { check: isDay },
  deliverTo: { check: isText(300) },
  message: { check: isNote(1000) },
};

export const offerFields: FieldSpec = {
  offer: { check: isPlainObject },
  recordVersion: { check: isVersion(1) },
};

/** The body of each step on one price request (spec 364, parts 4 and 5), by its address. */
export const priceRequestSteps: Record<string, FieldSpec> = {
  "add-suppliers": { supplierIds: { check: isListOf(isUuid, 1, 10) }, recordVersion: { check: isVersion(1) } },
  remind: { answerBy: { check: isDay }, recordVersion: { check: isVersion(1) } },
  choose: {
    offerId: { check: isUuid },
    notLowestReason: { check: isNote(1000) },
    fewSuppliersReason: { check: isNote(1000) },
    recordVersion: { check: isVersion(1) },
  },
  decide: {
    decision: { check: isOneOf(["approve", "send-back"]) },
    note: { check: isNote(1000) },
    recordVersion: { check: isVersion(1) },
  },
  cancel: { note: { check: isText(1000) }, recordVersion: { check: isVersion(1) } },
};

export const createOrderFields: FieldSpec = { orderId: { check: isUuid }, priceRequestId: { check: isUuid } };

export const changeOrderFields: FieldSpec = {
  order: { check: isPlainObject },
  recordVersion: { check: isVersion(1) },
};

/** The body of each step on one purchase order (spec 382), by its address. */
export const purchaseOrderSteps: Record<string, FieldSpec> = {
  decide: priceRequestSteps.decide,
  send: { how: { check: isOneOf(["email", "paper"]) }, recordVersion: { check: isVersion(1) } },
  "email-again": { recordVersion: { check: isVersion(1) } },
  "drop-change": { recordVersion: { check: isVersion(1) } },
  cancel: { note: { check: isText(1000) }, recordVersion: { check: isVersion(1) } },
  close: { note: { check: isText(1000) }, recordVersion: { check: isVersion(1) } },
};

const isQuantity = (value: unknown) => typeof value === "string" && /^\d{1,9}(\.\d{1,3})?$/.test(value);
const isDeliveryLine = (value: unknown) => {
  if (!isPlainObject(value)) return false;
  const line = value as Record<string, unknown>;
  return (
    Object.keys(line).length === 8 &&
    isUuid(line.lineId) &&
    [line.noteQuantity, line.countedQuantity, line.refusedQuantity].every(isQuantity) &&
    isNote(300)(line.refusedReason) &&
    (line.storeMaterialId === null || isUuid(line.storeMaterialId)) &&
    typeof line.needsInspection === "boolean" &&
    typeof line.sameUnit === "boolean"
  );
};

/** Deliveries (spec 383). Quantities only: no price goes in or comes out. */
export const receiveFields: FieldSpec = {
  deliveryId: { check: isUuid },
  orderId: { check: isUuid },
  noteNumber: { check: isNote(60) },
  lines: { check: isListOf(isDeliveryLine, 1, 20) },
  savedOnSiteAt: { check: isNote(40) },
};

export const attachDeliveryFields: FieldSpec = {
  deliveryId: { check: isUuid },
  orderId: { check: isUuid },
  lineId: { check: isUuid },
  storeDeliveryId: { check: isUuid },
  sameUnit: { check: (value) => typeof value === "boolean" },
};

export const deliveryLineSteps: Record<string, FieldSpec> = {
  "ask-inspection": {},
  "take-back": { reason: { check: isText(300) } },
};
