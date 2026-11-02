import { cookies } from "next/headers";

import type { Metadata } from "next";

import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";

import { SitePeriodReport } from "./site-period-report";

export const metadata: Metadata = { title: "Daily / weekly Site report | Blueprint Authority" };

export default async function Page() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  return <SitePeriodReport locale={locale} />;
}
