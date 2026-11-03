import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectContracts, SESSION_COOKIE } from "@/server/auth/bff";

import { WorkspaceHeader } from "../../../../../_components/workspace-header";
import { ContractorIpcClaims } from "./contractor-ipc-claims";
import { QsIpcCertificationQueue } from "./qs-ipc-certification-queue";
import { ReIpcCertificationQueue } from "./re-ipc-certification-queue";

export const metadata: Metadata = {
  title: "Payment quantity claim | Blueprint Authority",
  description: "Submit a quantity claim against accepted Site inspection records.",
};

type Props = { params: Promise<{ projectId: string; contractId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({ params }: Props) {
  const { projectId, contractId } = await params;
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].workspace.payments;
  if (!UUID.test(projectId) || !UUID.test(contractId)) return <Unavailable locale={locale} />;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  const contracts = await projectContracts(handle, projectId);
  if (contracts.status === "unauthenticated") redirect("/auth/v2/login");
  const contract = contracts.status === "ready" ? contracts.contracts.find((item) => item.id === contractId) : null;
  if (!contract) return <Unavailable locale={locale} />;

  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <WorkspaceHeader
        locale={locale}
        title={dashboardMessages[locale].workspace.payments.title}
        description={dashboardMessages[locale].workspace.payments.description}
        action={
          <Button asChild variant="outline">
            <Link href={`/dashboard/projects/${encodeURIComponent(projectId)}`}>
              {dashboardMessages[locale].workspace.projectOverview.action}
            </Link>
          </Button>
        }
      />
      <Card>
        <CardHeader>
          <CardTitle>{interpolate(copy.contract, { id: contract.id.slice(0, 8) })}</CardTitle>
          <CardDescription>{interpolate(copy.contractVersion, { version: contract.businessVersion })}</CardDescription>
        </CardHeader>
      </Card>
      <ContractorIpcClaims contractId={contractId} />
      <QsIpcCertificationQueue contractId={contractId} />
      <ReIpcCertificationQueue contractId={contractId} />
    </div>
  );
}

function Unavailable({ locale }: { locale: "en" | "ar" }) {
  const copy = dashboardMessages[locale].workspace.payments;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto mt-8 w-full max-w-3xl">
      <CardHeader>
        <CardTitle>{copy.unavailable}</CardTitle>
        <CardDescription>{copy.unavailableDescription}</CardDescription>
      </CardHeader>
    </Card>
  );
}
