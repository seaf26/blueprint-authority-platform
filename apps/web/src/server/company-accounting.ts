import "server-only";

import type {
  BankPage,
  BillDetail,
  BillList,
  Costs,
  MoneyDue,
  MonthlyFiles,
  Overview,
  PettyCash,
} from "@/lib/company/accounting";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

export type AccountingRead<T> =
  | { status: "ready"; data: T }
  | { status: "inaccessible" }
  | { status: "not-started" }
  | { status: "unavailable" };

async function read<T extends object>(handle: string, path: string, key: keyof T): Promise<AccountingRead<T>> {
  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/company/accounting${path}`);
  if (result.status === "ok") {
    const data = result.data as T | null;
    return data && typeof data === "object" && key in data ? { status: "ready", data } : { status: "unavailable" };
  }
  if (result.status === "failed" && result.code === "NOT_STARTED") return { status: "not-started" };
  return { status: result.httpStatus === 404 ? "inaccessible" : "unavailable" };
}

/** Spec 370: "inaccessible" for everyone outside the contractor company, and for roles without a part in its books. */
export const accountingOverview = (handle: string) => read<Overview>(handle, "", "can");
export const accountingBills = (handle: string) => read<BillList>(handle, "/bills", "bills");
export const accountingBill = (handle: string, id: string) =>
  read<BillDetail>(handle, `/bills/${encodeURIComponent(id)}`, "lines");
export const accountingMoneyDue = (handle: string) => read<MoneyDue>(handle, "/money-due", "certificates");
export const accountingPettyCash = (handle: string) => read<PettyCash>(handle, "/petty-cash", "floats");
export const accountingCosts = (handle: string) => read<Costs>(handle, "/costs", "projects");
export const accountingBank = (handle: string, statement: string | null) =>
  read<BankPage>(handle, `/bank${statement ? `?statement=${encodeURIComponent(statement)}` : ""}`, "statements");
export const accountingMonthlyFiles = (handle: string, month: string | null) =>
  read<MonthlyFiles>(handle, `/monthly-files${month ? `?month=${encodeURIComponent(month)}` : ""}`, "files");
