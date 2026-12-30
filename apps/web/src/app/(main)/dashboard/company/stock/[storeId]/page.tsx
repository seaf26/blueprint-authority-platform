import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { StatusBadge } from "@/components/app/status-badge";
import { EmptyState } from "@/components/empty-state";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { put, stockCopy } from "@/lib/i18n/stock-copy";
import { SESSION_COOKIE } from "@/server/auth/bff";
import { stockStore } from "@/server/company-stock";
import { UUID } from "@/server/onboarding/route-helpers";

import { OrderDeliveriesLink } from "./order-deliveries-link";
import { StoreWorkspace } from "./store-workspace";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${stockCopy[locale].title} | Blueprint Authority` };
}

/** Spec 366: one store. Receive, give out, ask, confirm, count, and what each BOQ item was planned to need. */
export default async function Page({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  if (!UUID.test(storeId)) notFound();
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = stockCopy[locale];
  const result = await stockStore(handle, storeId);
  const trail = [{ label: copy.back, href: "/dashboard/company/stock" }, { label: copy.siteStore }];
  if (result.status !== "ready") {
    return (
      <PageFrame locale={locale}>
        <PageHeader locale={locale} title={copy.title} breadcrumb={trail} />
        {result.status === "inaccessible" ? (
          <EmptyState title={copy.noAccess} description={copy.noAccessHelp} />
        ) : (
          <EmptyState title={copy.failed} />
        )}
      </PageFrame>
    );
  }
  const { store } = result.data;
  return (
    <PageFrame locale={locale}>
      <PageHeader
        locale={locale}
        title={<bdi>{store.name}</bdi>}
        breadcrumb={trail}
        actions={
          store.projectId && store.contractId ? (
            <OrderDeliveriesLink locale={locale} projectId={store.projectId} contractId={store.contractId} />
          ) : undefined
        }
        meta={
          <>
            {store.kind === "main" ? (
              <span>{copy.mainStore}</span>
            ) : (
              <bdi>{oneLanguage(store.projectLabel, locale)}</bdi>
            )}
            {store.location ? <bdi>{store.location}</bdi> : null}
            <span>
              {store.keepers.length > 0
                ? put(copy.keptBy, { names: store.keepers.join(locale === "ar" ? "، " : ", ") })
                : copy.noKeeper}
            </span>
            {store.active ? null : <StatusBadge status="pending">{copy.closed}</StatusBadge>}
          </>
        }
      />
      <StoreWorkspace locale={locale} page={result.data} />
    </PageFrame>
  );
}
