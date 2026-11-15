import type { ReactNode } from "react";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { projectContracts, SESSION_COOKIE } from "@/server/auth/bff";

import { ContractContextSwitcher } from "./contract-context-switcher";

export default async function ContractLayout({
  children,
  params,
}: Readonly<{ children: ReactNode; params: Promise<{ projectId: string; contractId: string }> }>) {
  const [{ projectId, contractId }, cookieStore] = await Promise.all([params, cookies()]);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const result = await projectContracts(handle, projectId);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  const contracts = result.status === "ready" ? result.contracts : [];
  const current = contracts.find((contract) => contract.id === contractId);

  return (
    <>
      {current ? (
        <ContractContextSwitcher
          contractId={contractId}
          contracts={contracts.map(({ id }) => id)}
          locale={resolveDashboardLocale(cookieStore.get("ba_locale")?.value)}
          projectId={projectId}
        />
      ) : null}
      {children}
    </>
  );
}
