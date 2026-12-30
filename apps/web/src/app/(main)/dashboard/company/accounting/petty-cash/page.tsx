import { accountingPettyCash } from "@/server/company-accounting";

import { AccountingPage, accountingTitle } from "../accounting-page";
import { PettyBoard } from "./petty-board";

export const generateMetadata = () => accountingTitle("petty");

/** Spec 370: cash held on site. */
export default function Page() {
  return (
    <AccountingPage title={(copy) => copy.tabs.petty} help={(copy) => copy.petty.help} read={accountingPettyCash}>
      {(data, locale) => <PettyBoard locale={locale} data={data} />}
    </AccountingPage>
  );
}
