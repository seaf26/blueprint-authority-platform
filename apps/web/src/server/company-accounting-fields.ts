import "server-only";

import { type FieldSpec, isOneOf, isUuid } from "@/server/onboarding/route-helpers";

/** Shapes of the accounting commands (spec 370). The API decides on roles, sums and states; these only drop odd bodies. */
const minor = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 0;
const count = minor;
/** Money in or out. */
const signed = (value: unknown) => Number.isSafeInteger(value);
const records = (most: number) => (value: unknown) =>
  Array.isArray(value) && value.length <= most && value.every(record);
const flag = (value: unknown) => typeof value === "boolean";
const text = (max: number) => (value: unknown) => value === null || (typeof value === "string" && value.length <= max);
const orNull = (check: (value: unknown) => boolean) => (value: unknown) => value === null || check(value);
const date = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
const record = (value: unknown) => typeof value === "object" && value !== null && !Array.isArray(value);
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

const VERSION: FieldSpec = { recordVersion: { check: count } };
const REASON: FieldSpec = { reason: { check: text(300) } };
const ACCOUNT: FieldSpec = {
  nameAr: { check: text(160) },
  nameEn: { check: text(160) },
  code: { check: text(40) },
  costLine: { check: text(16) },
  active: { check: flag },
  ...VERSION,
};
const OUTSIDE_PROJECT: FieldSpec = {
  name: { check: text(160) },
  clientName: { check: text(160) },
  contractValueMinor: { check: orNull(minor) },
  active: { check: flag },
  ...VERSION,
};
const PARTS: FieldSpec = {
  workMinor: { check: minor },
  vatMinor: { check: minor },
  retentionMinor: { check: minor },
  advanceMinor: { check: minor },
  deductionMinor: { check: minor },
};
const STATEMENT: FieldSpec = {
  id: { check: isUuid },
  fromDate: { check: date },
  toDate: { check: date },
  openingMinor: { check: signed },
  closingMinor: { check: signed },
  lines: { check: records(2000) },
};

type Command = readonly [method: "POST" | "PUT", path: RegExp, fields: FieldSpec, api?: (path: string) => string];
const at = (pattern: string) => new RegExp(`^${pattern.replaceAll("{id}", UUID)}$`);
/** The last word of the address is a step: "bills/ID/approve" is "bills/ID/commands:approve" in the API. */
const step = (path: string) => path.replace(/\/([a-z-]+)$/, "/commands:$1");

const COMMANDS: readonly Command[] = [
  ["POST", at("start"), { startDate: { check: date } }, () => "commands:start"],
  ["PUT", at("limit"), { directorLimitMinor: { check: orNull(minor) }, ...VERSION }],
  ["POST", at("accounts"), ACCOUNT],
  ["PUT", at("accounts/{id}"), ACCOUNT],
  ["POST", at("accounts/approve"), { listVersion: { check: count } }, step],
  ["POST", at("outside-projects"), OUTSIDE_PROJECT],
  ["PUT", at("outside-projects/{id}"), OUTSIDE_PROJECT],
  [
    "POST",
    at("bills"),
    {
      id: { check: isUuid },
      kind: { check: isOneOf(["supplier", "wages"]) },
      placeId: { check: orNull(isUuid) },
      supplierName: { check: text(160) },
      taxNumber: { check: text(40) },
      billNumber: { check: text(60) },
      billDate: { check: date },
      dueDate: { check: date },
      lines: { check: (value) => Array.isArray(value) && value.length <= 20 && value.every(record) },
      vatMinor: { check: minor },
      deductionMinor: { check: minor },
      asOrdered: { check: flag },
      hasArrived: { check: flag },
      checkNote: { check: text(300) },
      ...VERSION,
    },
  ],
  ["POST", at("bills/{id}/(send|approve|send-back|cancel)"), { ...VERSION, ...REASON }, step],
  [
    "POST",
    at("bills/{id}/payments"),
    {
      id: { check: isUuid },
      paidOn: { check: date },
      dueOn: { check: orNull(date) },
      amountMinor: { check: minor },
      method: { check: isOneOf(["transfer", "cheque"]) },
      reference: { check: text(80) },
    },
  ],
  ["POST", at("bill-payments/{id}/cancel"), REASON, step],
  ["PUT", at("certificates/{id}/parts"), { ...PARTS, ...VERSION }],
  [
    "POST",
    at("outside-certificates"),
    {
      ...PARTS,
      id: { check: isUuid },
      placeId: { check: isUuid },
      number: { check: text(60) },
      approvedOn: { check: date },
      dueDate: { check: orNull(date) },
    },
  ],
  [
    "POST",
    at("outside-certificates/{id}/receipts"),
    {
      id: { check: isUuid },
      receivedOn: { check: date },
      amountMinor: { check: minor },
      reference: { check: text(80) },
    },
  ],
  ["POST", at("outside-certificates/{id}/cancel"), REASON, step],
  ["POST", at("petty-cash"), { placeId: { check: isUuid }, holderAccountId: { check: isUuid } }],
  ["PUT", at("petty-cash/{id}"), { active: { check: flag }, ...VERSION }],
  [
    "POST",
    at("petty-cash/{id}/moves"),
    {
      id: { check: isUuid },
      kind: { check: isOneOf(["top-up", "return", "receipt", "count"]) },
      on: { check: date },
      amountMinor: { check: minor },
      description: { check: text(200) },
      reference: { check: text(80) },
      savedOnSiteAt: { check: text(40) },
    },
  ],
  [
    "POST",
    at("petty-moves/{id}/(approve|refuse)"),
    {
      ...VERSION,
      accountId: { check: orNull(isUuid) },
      on: { check: orNull(date) },
      reference: { check: text(80) },
      ...REASON,
    },
    step,
  ],
  [
    "POST",
    at("costs/{id}/budgets"),
    { lines: { check: record }, note: { check: text(300) }, lastVersion: { check: count } },
  ],
  ["POST", at("budgets/{id}/(approve|send-back)"), REASON, step],
  [
    "POST",
    at("monthly-files"),
    {
      month: { check: (value) => typeof value === "string" && /^\d{4}-\d{2}$/.test(value) },
      entries: { check: count },
      totalMinor: { check: minor },
    },
  ],
  ["POST", at("monthly-files/{id}/imported"), {}, step],
  // Spec 384. The bank file itself is never sent, only the rows the Accountant saw.
  [
    "PUT",
    at("bank"),
    {
      bankName: { check: text(60) },
      lastDigits: { check: orNull((value) => typeof value === "string" && /^\d{4}$/.test(value)) },
      openingMinor: { check: signed },
      items: { check: records(200) },
      ...VERSION,
    },
  ],
  ["POST", at("bank-statements"), STATEMENT],
  ["POST", at("bank-statements/check"), STATEMENT, step],
  ["POST", at("bank-statements/{id}/accept"), { pairs: { check: records(2000) }, ...VERSION }, step],
  [
    "POST",
    at("bank-statements/{id}/(send|confirm|send-back|remove)"),
    { ...VERSION, correctedMinor: { check: orNull(signed) }, ...REASON },
    step,
  ],
  [
    "PUT",
    at("bank-lines/{id}"),
    {
      bookKeys: {
        check: (value) => Array.isArray(value) && value.length <= 50 && value.every((key) => typeof key === "string"),
      },
      accountId: { check: orNull(isUuid) },
      note: { check: text(160) },
      ...VERSION,
    },
  ],
];

/** The API address and allowed fields of a command, or null when there is no such command. */
export function accountingCommand(method: "POST" | "PUT", path: string): { path: string; fields: FieldSpec } | null {
  const found = COMMANDS.find(([verb, pattern]) => verb === method && pattern.test(path));
  return found ? { path: `/api/v1/company/accounting/${found[3]?.(path) ?? path}`, fields: found[2] } : null;
}

export const isPaperUpload = (path: string) => at("papers/(bill|payment|petty)/{id}").test(path);
export const isPaper = (path: string) => at("papers/{id}").test(path);
export const isMonthlyFile = (path: string) => at("monthly-files/{id}").test(path);
