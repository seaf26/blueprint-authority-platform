import { accountingOverview } from "@/server/company-accounting";

import { AccountingPage, accountingTitle } from "../accounting-page";
import { AccountsBoard } from "./accounts-board";

export const generateMetadata = () => accountingTitle("accounts");

/** Spec 370: the accounts list and its codes. */
export default function Page() {
  return (
    <AccountingPage title={(copy) => copy.tabs.accounts} help={(copy) => copy.accounts.help} read={accountingOverview}>
      {(data, locale) => <AccountsBoard locale={locale} data={data} />}
    </AccountingPage>
  );
}
