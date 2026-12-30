import { accountingBills } from "@/server/company-accounting";

import { AccountingPage, accountingTitle } from "../accounting-page";
import { BillsBoard } from "./bills-board";

export const generateMetadata = () => accountingTitle("bills");

/** Spec 370: what the company owes. */
export default function Page() {
  return (
    <AccountingPage title={(copy) => copy.tabs.bills} help={(copy) => copy.bills.help} read={accountingBills}>
      {(data, locale) => <BillsBoard locale={locale} data={data} />}
    </AccountingPage>
  );
}
