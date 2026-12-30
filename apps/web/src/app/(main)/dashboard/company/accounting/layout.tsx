import type { ReactNode } from "react";

import { cookies } from "next/headers";

import { SectionTabs } from "@/components/app/section-tabs";
import { ACCOUNTING_PATH } from "@/lib/company/accounting";
import { accountingCopy } from "@/lib/i18n/accounting-copy";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { accountingOverview } from "@/server/company-accounting";

import { ShowOpenTab } from "./show-open-tab";

/** The pages of the company's books as one row of tabs; each person gets only the ones they can open. */
export default async function Layout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = accountingCopy[locale];
  const overview = handle ? await accountingOverview(handle) : null;
  const can = overview?.status === "ready" && overview.data.started ? overview.data.can : null;
  const pages = can
    ? [
        { id: "overview", label: copy.tabs.overview, path: "", show: true },
        { id: "bills", label: copy.tabs.bills, path: "/bills", show: can.seeMoney },
        { id: "money-due", label: copy.tabs.moneyDue, path: "/money-due", show: can.seeMoney },
        { id: "petty-cash", label: copy.tabs.petty, path: "/petty-cash", show: can.seePetty },
        { id: "costs", label: copy.tabs.costs, path: "/costs", show: can.seeCosts },
        { id: "bank", label: copy.tabs.bank, path: "/bank", show: can.seeBooks },
        { id: "monthly-file", label: copy.tabs.file, path: "/monthly-file", show: can.seeBooks },
        { id: "accounts", label: copy.tabs.accounts, path: "/accounts", show: can.seeBooks },
      ]
    : [];
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <SectionTabs
        label={copy.title}
        tabs={pages
          .filter((page) => page.show)
          .map(({ id, label, path }) => ({ id, label, href: `${ACCOUNTING_PATH}${path}`, nested: path !== "" }))}
      />
      <ShowOpenTab />
      {children}
    </div>
  );
}
