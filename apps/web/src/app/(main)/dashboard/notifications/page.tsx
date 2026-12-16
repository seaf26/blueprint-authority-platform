import { cookies } from "next/headers";

import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";

import { NotificationsPageList } from "./notifications-page-list";

export default async function NotificationsPage() {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return <NotificationsPageList locale={locale} />;
}
