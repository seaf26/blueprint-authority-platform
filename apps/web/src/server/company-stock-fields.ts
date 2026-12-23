import "server-only";

import { NextResponse } from "next/server";

import { type FieldSpec, isOneOf, isUuid } from "@/server/onboarding/route-helpers";

/** Shapes of the stock commands (spec 366). The API decides on limits, roles and stock; these only drop odd bodies. */
const quantity = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0;
const flag = (value: unknown) => typeof value === "boolean";
const version = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
const text = (max: number) => (value: unknown) => value === null || (typeof value === "string" && value.length <= max);
const orNull = (check: (value: unknown) => boolean) => (value: unknown) => value === null || check(value);
const direct = (value: unknown) =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).sort().join() === "issueId,reason,workArea,workItemId";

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
} satisfies Record<string, FieldSpec>;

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

export const stockNotFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });
