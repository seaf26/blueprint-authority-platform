import type { BillDetail, BillList } from "@/lib/company/accounting";
import { type AccountingRead, accountingBill, accountingBills } from "@/server/company-accounting";
import { isUuid } from "@/server/onboarding/route-helpers";

import { AccountingPage, accountingTitle } from "../../accounting-page";
import { BillView } from "./bill-view";

export const generateMetadata = () => accountingTitle("bills");

async function readBill(handle: string, billId: string): Promise<AccountingRead<{ bill: BillDetail; list: BillList }>> {
  if (!isUuid(billId)) return { status: "inaccessible" };
  const [bill, list] = await Promise.all([accountingBill(handle, billId), accountingBills(handle)]);
  if (bill.status !== "ready") return bill;
  return list.status === "ready"
    ? { status: "ready", data: { bill: bill.data, list: list.data } }
    : { status: "unavailable" };
}

/** Spec 370: one bill, its paper, its approval and its payments. */
export default async function Page({ params }: { params: Promise<{ billId: string }> }) {
  const { billId } = await params;
  return (
    <AccountingPage title={(copy) => copy.tabs.bills} help={() => ""} read={(handle) => readBill(handle, billId)}>
      {(data, locale) => <BillView locale={locale} bill={data.bill} list={data.list} />}
    </AccountingPage>
  );
}
