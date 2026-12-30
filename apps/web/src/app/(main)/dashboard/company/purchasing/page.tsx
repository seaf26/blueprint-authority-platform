import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { isPurchasingBook, purchasingCopy } from "@/lib/purchasing/purchasing";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { PurchasingWorkspace } from "./purchasing-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${purchasingCopy[locale].pageTitle} | Blueprint Authority` };
}

/** The contractor company's private suppliers and buying rules (spec 364, part 1). */
export default async function Page() {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = purchasingCopy[locale];
  const result = await onboardingSessionRequest(handle, "GET", "/api/v1/company/purchasing");
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  const book = result.status === "ok" && isPurchasingBook(result.data) ? result.data : null;
  const refused = result.status === "failed" && result.httpStatus === 404;
  return (
    <PageFrame locale={locale}>
      {book ? (
        <PurchasingWorkspace locale={locale} initial={book} />
      ) : (
        <PageHeader
          locale={locale}
          title={copy.pageTitle}
          description={refused ? copy.notAllowed : copy.loadFailed}
          actions={
            <Button asChild variant="outline">
              <Link href="/dashboard">{copy.goHome}</Link>
            </Button>
          }
        />
      )}
    </PageFrame>
  );
}
