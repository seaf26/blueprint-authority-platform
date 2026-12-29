import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { equipmentCopy, isEquipmentList } from "@/lib/company/equipment";
import { bookingCopy, isBookingList } from "@/lib/company/equipment-bookings";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { BookingsWorkspace } from "./bookings-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${bookingCopy[locale].title} | Blueprint Authority` };
}

/** Which machine goes to which project and when: requests, a four-week calendar, and what is out now (spec 375). */
export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const [bookings, machines] = await Promise.all([
    onboardingSessionRequest(handle, "GET", "/api/v1/company/equipment-bookings"),
    onboardingSessionRequest(handle, "GET", "/api/v1/company/equipment"),
  ]);
  if (bookings.status === "unauthenticated") redirect("/auth/v2/login");
  const list = bookings.status === "ok" && isBookingList(bookings.data) ? bookings.data : null;
  const equipment = machines.status === "ok" && isEquipmentList(machines.data) ? machines.data : null;
  return (
    <PageFrame locale={locale}>
      {list && equipment ? (
        <BookingsWorkspace locale={locale} initial={list} machines={equipment.machines} />
      ) : (
        <PageHeader
          locale={locale}
          title={bookingCopy[locale].title}
          description={bookings.httpStatus === 404 ? equipmentCopy[locale].notContractor : bookingCopy[locale].failed}
        />
      )}
    </PageFrame>
  );
}
