import { type ReactNode, Suspense } from "react";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { cn } from "cn";

import { AppSidebar } from "@/app/(main)/dashboard/_components/sidebar/app-sidebar";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { companySetupCopy } from "@/lib/i18n/company-setup-copy";
import { dashboardMessages, interpolate, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { firstPasswordCopy } from "@/lib/i18n/first-password-copy";
import { parseAccountDisplayPreferences } from "@/lib/preferences/account-preferences.mjs";
import {
  parseRememberedWorkContext,
  REMEMBERED_WORK_CONTEXT_COOKIE,
} from "@/navigation/sidebar/remembered-work-context.mjs";
import { currentAccessGrants, currentCustomer, hasSession, permittedProjects, SESSION_COOKIE } from "@/server/auth/bff";
import { hasActiveDashboardSession } from "@/server/auth/dashboard-access.mjs";
import { designViewProjects, listedProjects } from "@/server/auth/listed-projects";
import { accountingOverview } from "@/server/company-accounting";
import { priceBuildups } from "@/server/company-rates";
import { stockOverview } from "@/server/company-stock";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";
import { getPreference } from "@/server/server-actions";

import { AccountPreferencesSync } from "./_components/account-preferences-sync";
import { CompanySetupForm, type CompanySetupProfile } from "./_components/company-setup-form";
import { FormDraftKeeper } from "./_components/form-draft-keeper";
import { LayoutControls } from "./_components/header/layout-controls";
import { LocaleSwitcher } from "./_components/header/locale-switcher";
import { DashboardLocaleSync } from "./_components/header/locale-sync";
import { NotificationsBell } from "./_components/header/notifications-bell";
import { PlaceBar } from "./_components/header/place-bar";
import { QuickCreateMenu } from "./_components/header/quick-create-menu";
import { SearchDialog } from "./_components/header/search-dialog";
import { SiteAgentButton } from "./_components/header/site-agent-button";
import { OutboxSender } from "./_components/outbox-sender";
import { ServiceWorkerRegistration } from "./_components/service-worker-registration";
import { ViewerAccessProvider } from "./_components/viewer-access";
import { WorkContextProvider } from "./_components/work-context";
import { PasswordChangeForm } from "./account/_components/password-change-form";

export default async function Layout({ children }: Readonly<{ children: ReactNode }>) {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const sessionHandle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!sessionHandle || !(await hasActiveDashboardSession(sessionHandle, hasSession))) {
    redirect("/auth/v2/login");
  }

  const account = await currentCustomer(sessionHandle);
  if (account.status === "unauthenticated") redirect("/auth/v2/login");
  if (account.status === "unsupported") redirect("/unauthorized");
  if (account.status === "unavailable") return <CurrentAccountUnavailable locale={locale} />;

  // Spec 360 part 2: an account made by a tender invitation email changes its emailed password before anything else.
  const passwordStatus = await onboardingSessionRequest(sessionHandle, "GET", "/api/v1/me/password-status");
  if (passwordStatus.status === "ok" && (passwordStatus.data as { mustChange?: unknown } | null)?.mustChange === true) {
    const words = firstPasswordCopy[locale];
    return (
      <main
        className="mx-auto grid min-h-svh max-w-md content-center gap-4 p-6"
        dir={locale === "ar" ? "rtl" : "ltr"}
        lang={locale}
      >
        <h1 className="font-semibold text-2xl">{words.title}</h1>
        <p className="text-muted-foreground text-sm">{words.body}</p>
        <PasswordChangeForm locale={locale} />
      </main>
    );
  }

  // Spec 362: a company created by a tender invitation email fills in its own details next (logo optional).
  const companySetup = await onboardingSessionRequest(sessionHandle, "GET", "/api/v1/me/company-setup");
  if (companySetup.status === "ok" && (companySetup.data as { required?: unknown } | null)?.required === true) {
    const profile = await onboardingSessionRequest(sessionHandle, "GET", "/api/v1/company/profile");
    if (profile.status === "ok" && profile.data) {
      const words = companySetupCopy[locale];
      return (
        <main
          className="mx-auto grid min-h-svh max-w-xl content-center gap-4 p-6"
          dir={locale === "ar" ? "rtl" : "ltr"}
          lang={locale}
        >
          <h1 className="font-semibold text-2xl">{words.title}</h1>
          <p className="text-muted-foreground text-sm">{words.body}</p>
          <CompanySetupForm
            accountId={account.customer.id}
            copy={words}
            initial={profile.data as CompanySetupProfile}
          />
        </main>
      );
    }
  }

  const [access, permittedProjectList, lookResult, peopleSwitch, books] = await Promise.all([
    currentAccessGrants(sessionHandle),
    permittedProjects(sessionHandle),
    // Owner decision 2026-12-08: each person's dashboard look is saved to their account.
    onboardingSessionRequest(sessionHandle, "GET", "/api/v1/me/display-preferences"),
    // Spec 368: the People page is in the menu while HR is on, and for the administrator who can switch it on.
    onboardingSessionRequest(sessionHandle, "GET", "/api/v1/company/people/settings"),
    // Spec 370: who reaches the company's books depends on more than one role (a Contracts Manager through the tender,
    // a site person through the petty cash they hold), so the server is asked.
    account.customer.companyTypes.includes("Contractor") ? accountingOverview(sessionHandle) : null,
  ]);
  const accountLook = lookResult.status === "ok" ? parseAccountDisplayPreferences(lookResult.data) : null;
  if (permittedProjectList.status === "unauthenticated") redirect("/auth/v2/login");
  const accessGrants =
    access.status === "ready" ? access.grants.map(({ roleId, permissionIds }) => ({ roleId, permissionIds })) : [];
  const people =
    peopleSwitch.status === "ok"
      ? (peopleSwitch.data as {
          enabled?: unknown;
          canSwitch?: unknown;
          attendance?: unknown;
          workers?: unknown;
          leave?: unknown;
          overtime?: unknown;
          loans?: unknown;
        })
      : null;
  if (people?.enabled === true || people?.canSwitch === true) {
    accessGrants.push({ roleId: "company-people", permissionIds: ["company.people.open"] });
  }
  // Spec 371: shown to people with a day of their own, a place to mark, or every place (the HR Officer).
  if (people?.attendance === true) {
    accessGrants.push({ roleId: "company-attendance", permissionIds: ["company.attendance.open"] });
  }
  // Spec 373: shown to the contractor's people who tick, approve or watch over daily-paid workers.
  if (people?.workers === true) {
    accessGrants.push({ roleId: "company-workers", permissionIds: ["company.workers.open"] });
  }
  // Spec 377: shown to people with a record of their own, and to those who enter or confirm.
  if (people?.leave === true) {
    accessGrants.push({ roleId: "company-leave", permissionIds: ["company.leave.open"] });
  }
  // Spec 378: the same people have a part in overtime.
  if (people?.overtime === true) {
    accessGrants.push({ roleId: "company-overtime", permissionIds: ["company.overtime.open"] });
  }
  // Spec 379: people with a record of their own, HR, the directors and whoever records the money.
  if (people?.loans === true) {
    accessGrants.push({ roleId: "company-loans", permissionIds: ["company.loans.open"] });
  }

  // Spec 366: a contractor's company administrator opens the stores but holds no role grant, so the menu is told here.
  // Asked only for contractor people whose own grants do not already show the page.
  const stockByRole = accessGrants.some(
    (grant) =>
      grant.permissionIds.includes("stock.store.keep") ||
      (["contractor-director", "contractor-site-manager", "contractor-site-engineer"].includes(grant.roleId) &&
        grant.permissionIds.includes("contract.read")),
  );
  const opensStores =
    account.customer.companyTypes.includes("Contractor") &&
    !stockByRole &&
    (await stockOverview(sessionHandle)).status === "ready";
  // Owner answer 23 Dec 2026: storekeepers do not see unit prices. A second role can open the library again, so the
  // server is asked, and only for people who hold the Storekeeper role.
  const pricesClosed =
    accessGrants.some((grant) => grant.roleId === "contractor-storekeeper") &&
    (await priceBuildups(sessionHandle)) === null;
  const menuGrants = [
    ...accessGrants,
    ...(opensStores ? [{ roleId: "company-administrator", permissionIds: ["stock.store.open"] }] : []),
    ...(pricesClosed ? [{ roleId: "company-prices", permissionIds: ["company.prices.closed"] }] : []),
  ];

  if (books?.status === "ready" && (books.data.started || books.data.can.seeMoney)) {
    accessGrants.push({ roleId: "company-accounting", permissionIds: ["accounting.open"] });
  }

  // Owner decision 2026-12-09: projects reached only through a tender or contract role are listed too, and open there.
  let projectListComplete = permittedProjectList.status === "ready" && permittedProjectList.nextCursor === null;
  const listed =
    permittedProjectList.status === "ready"
      ? await listedProjects(
          sessionHandle,
          permittedProjectList.projects,
          access.status === "ready" ? access.grants : null,
          {
            complete: projectListComplete,
            fallbackLabel: (projectId) =>
              interpolate(dashboardMessages[locale].nav.projectFallbackLabel, { ref: projectId.slice(0, 8) }),
          },
        )
      : [];
  // A design consultant's projects come through each discipline's Design view, so the picker asks for those too.
  const designView =
    permittedProjectList.status === "ready" && account.customer.companyTypes.includes("Consultant")
      ? await designViewProjects(
          sessionHandle,
          listed.map(({ id }) => id),
        )
      : null;
  if (designView && !designView.complete) projectListComplete = false;
  const pickerProjects = designView ? [...listed, ...designView.projects] : listed;

  // The project chosen last stays selected on pages whose address names no project (owner report 2026-12-09).
  const savedWork = parseRememberedWorkContext(
    cookieStore.get(REMEMBERED_WORK_CONTEXT_COOKIE)?.value,
    account.customer.id,
    projectListComplete ? pickerProjects.map(({ id }) => id) : null,
  );
  // Owner report 2026-12-10: a person with only one project has it chosen for them; nothing to pick.
  const soleProjectId = projectListComplete && pickerProjects.length === 1 ? pickerProjects[0]?.id : undefined;
  const rememberedWork = savedWork.projectId || !soleProjectId ? savedWork : { projectId: soleProjectId };

  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";
  const direction = locale === "ar" ? "rtl" : "ltr";
  const [variant, collapsible] = await Promise.all([
    getPreference("sidebar_variant"),
    getPreference("sidebar_collapsible"),
  ]);

  return (
    <WorkContextProvider accountId={account.customer.id} initial={rememberedWork}>
      <ViewerAccessProvider companyTypes={account.customer.companyTypes} accountId={account.customer.id}>
        <SidebarProvider
          dir={direction}
          defaultOpen={defaultOpen}
          style={
            {
              "--sidebar-width": "calc(var(--spacing) * 68)",
            } as React.CSSProperties
          }
        >
          <AppSidebar
            variant={variant}
            collapsible={collapsible}
            locale={locale}
            companyTypes={account.customer.companyTypes}
            accessGrants={menuGrants}
            projects={pickerProjects.map(({ id, label, reach }) => ({ id, label, reach }))}
            user={{ name: account.customer.label, detail: dashboardMessages[locale].nav.currentAccount }}
          />
          <SidebarInset
            className={cn(
              "[html[data-content-layout=centered]_&>*]:mx-auto",
              "[html[data-content-layout=centered]_&>*]:w-full",
              "[html[data-content-layout=centered]_&>*]:max-w-screen-2xl",
              "peer-data-[variant=inset]:border",
              "[--dashboard-header-height:--spacing(12)]",
              // The manual uses the whole width, and its side menus stay in view while the page scrolls.
              "has-data-[docs-page]:[&>*]:max-w-none!",
              "min-w-0 overflow-x-clip",
            )}
          >
            <header
              className={cn(
                "flex h-12 shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12",
                // Handle sticky navbar style with conditional classes so blur, background, z-index, and rounded corners remain consistent across all SidebarVariant layouts.
                "[html[data-navbar-style=sticky]_&]:bg-background/50 [html[data-navbar-style=sticky]_&]:sticky [html[data-navbar-style=sticky]_&]:top-0 [html[data-navbar-style=sticky]_&]:z-50 [html[data-navbar-style=sticky]_&]:overflow-hidden [html[data-navbar-style=sticky]_&]:rounded-t-[inherit] [html[data-navbar-style=sticky]_&]:backdrop-blur-md",
              )}
            >
              <div className="flex w-full items-center justify-between px-4 lg:px-6">
                <div className="flex min-w-0 flex-1 items-center gap-1 lg:gap-2">
                  <SidebarTrigger aria-label={dashboardMessages[locale].nav.toggleSidebar} className="-ms-1" />
                  <Separator
                    orientation="vertical"
                    className="mx-2 hidden data-[orientation=vertical]:h-4 data-[orientation=vertical]:self-center sm:block"
                  />
                  <PlaceBar
                    locale={locale}
                    projects={pickerProjects}
                    hasMore={permittedProjectList.status === "ready" && permittedProjectList.nextCursor !== null}
                    companyTypes={account.customer.companyTypes}
                  />
                  <SearchDialog
                    locale={locale}
                    companyTypes={account.customer.companyTypes}
                    accessGrants={menuGrants}
                  />
                </div>
                <div className="flex shrink-0 items-center gap-1 sm:gap-2">
                  {/* Spec 357, owner 15 Dec 2026: the site agent, on every page. Not drawn while the AI is off. */}
                  <Suspense fallback={null}>
                    <SiteAgentButton locale={locale} />
                  </Suspense>
                  {/* Owner request 16 Dec 2026: a notifications bell on every page, across all the person's projects. */}
                  <NotificationsBell locale={locale} />
                  <LocaleSwitcher locale={locale} />
                  <LayoutControls locale={locale} />
                  {/* Owner pick 15 Dec 2026 (design option A): + Create at the end of the bar, set apart by a divider. */}
                  <Separator
                    orientation="vertical"
                    className="mx-1 hidden data-[orientation=vertical]:h-5 data-[orientation=vertical]:self-center md:block"
                  />
                  <QuickCreateMenu
                    locale={locale}
                    companyTypes={account.customer.companyTypes}
                    accessGrants={accessGrants}
                  />
                </div>
              </div>
            </header>
            {/* Pages can set data-content-padding="false" to render full-bleed app layouts. */}
            <div
              data-dashboard-content=""
              className="min-h-0 min-w-0 flex-1 overflow-x-hidden has-data-[docs-page]:overflow-x-clip px-4 pt-5 pb-24 md:pb-10 has-data-[content-padding=false]:p-0 md:px-8 md:pt-7 md:has-data-[content-padding=false]:p-0"
            >
              {children}
            </div>
          </SidebarInset>
          {/* On phones the + Create button floats in the bottom corner instead (owner request 15 Dec 2026). */}
          <QuickCreateMenu
            floating
            locale={locale}
            companyTypes={account.customer.companyTypes}
            accessGrants={accessGrants}
          />
          <ServiceWorkerRegistration />
          <OutboxSender />
          <FormDraftKeeper accountId={account.customer.id} locale={locale} />
          <AccountPreferencesSync accountId={account.customer.id} initial={accountLook} />
          <DashboardLocaleSync locale={locale} />
        </SidebarProvider>
      </ViewerAccessProvider>
    </WorkContextProvider>
  );
}

function CurrentAccountUnavailable({ locale }: { locale: "en" | "ar" }) {
  const copy = dashboardMessages[locale].nav;
  return (
    <main
      className="flex min-h-screen items-center justify-center p-6"
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
    >
      <section className="bg-card text-card-foreground w-full max-w-lg rounded-lg border p-6">
        <h1 className="text-lg font-semibold">{copy.accountUnavailableTitle}</h1>
        <p className="text-muted-foreground mt-2 text-sm">{copy.accountUnavailableDescription}</p>
      </section>
    </main>
  );
}
