import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { roleHomeCopy } from "@/lib/i18n/role-home-copy";
import { currentCustomer, permittedProjects, SESSION_COOKIE } from "@/server/auth/bff";

import { loadContractorGroups } from "./_home/load-contractor";
import { RoleHome } from "./_home/role-home";
import { homeKindFor } from "./role-home.mjs";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: roleHomeCopy[locale].title };
}

/** Home for owners, consultants and contractors; every other account keeps the portfolio overview. */
export default async function Page() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const account = await currentCustomer(handle);
  if (account.status === "unauthenticated") redirect("/auth/v2/login");
  if (account.status !== "ready") redirect("/dashboard/projects");
  const kind = homeKindFor(account.customer.companyTypes);
  if (kind !== "contractor") redirect("/dashboard/projects");

  const [groups, projects] = await Promise.all([loadContractorGroups(handle, locale, Date.now()), permittedProjects(handle)]);
  if (projects.status === "unauthenticated") redirect("/auth/v2/login");
  const list = projects.status === "ready" ? projects.projects.map(({ id, label }) => ({ id, label })) : [];

  return (
    <RoleHome
      companyLabel={account.customer.label}
      groups={groups}
      kind={kind}
      locale={locale}
      projects={list}
      projectsComplete={projects.status === "ready" && projects.nextCursor === null}
    />
  );
}
