import { accountingMonthlyFiles } from "@/server/company-accounting";

import { AccountingPage, accountingTitle } from "../accounting-page";
import { FileBoard } from "./file-board";

export const generateMetadata = () => accountingTitle("file");

/** Spec 370: one Excel file a month for the company's own accounting system. */
export default async function Page({ searchParams }: { searchParams: Promise<{ month?: string | string[] }> }) {
  const { month } = await searchParams;
  const asked = typeof month === "string" && /^\d{4}-\d{2}$/.test(month) ? month : null;
  return (
    <AccountingPage
      title={(copy) => copy.tabs.file}
      help={(copy) => copy.file.help}
      read={(handle) => accountingMonthlyFiles(handle, asked)}
    >
      {(data, locale) => <FileBoard key={data.month} locale={locale} data={data} />}
    </AccountingPage>
  );
}
