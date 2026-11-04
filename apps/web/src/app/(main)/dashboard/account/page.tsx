import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";

import { LayoutControls } from "../_components/header/layout-controls";
import { LocaleSwitcher } from "../_components/header/locale-switcher";
import { LogoutButton } from "./_components/logout-button";
import { PasswordChangeForm } from "./_components/password-change-form";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = dashboardMessages[locale].accountSettings;
  return {
    title: `${copy.title} | Blueprint Authority`,
    description: copy.description,
  };
}

export default async function AccountSettingsPage() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = dashboardMessages[locale].accountSettings;
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const result = await currentCustomer(handle);
  if (result.status === "unauthenticated") redirect("/auth/v2/login");
  if (result.status === "unsupported") redirect("/unauthorized");

  if (result.status === "unavailable") {
    return (
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6">
        <header className="max-w-2xl space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
          <p className="text-muted-foreground text-sm">{copy.description}</p>
        </header>
        <Card>
          <CardHeader>
            <CardTitle>{copy.accountUnavailable}</CardTitle>
            <CardDescription>{copy.accountUnavailableDescription}</CardDescription>
          </CardHeader>
        </Card>
      </main>
    );
  }

  const customer = result.customer;

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-7">
      <header className="max-w-2xl space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>{copy.companyAccount}</CardTitle>
          <CardDescription>{copy.companyAccountDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="divide-y text-sm">
            <div className="grid gap-1 py-3 sm:grid-cols-[minmax(12rem,1fr)_2fr] sm:gap-4">
              <dt className="text-muted-foreground">{copy.accountName}</dt>
              <dd className="font-medium">{customer.label}</dd>
            </div>
            <div className="grid gap-1 py-3 sm:grid-cols-[minmax(12rem,1fr)_2fr] sm:gap-4">
              <dt className="text-muted-foreground">{copy.companyId}</dt>
              <dd className="font-mono text-xs break-all" dir="ltr">
                {customer.companyId}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.preferencesTitle}</CardTitle>
          <CardDescription>{copy.preferencesDescription}</CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          <div className="flex flex-col gap-3 py-4 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h2 className="text-sm font-medium">{copy.language}</h2>
              <p className="text-muted-foreground text-sm">{copy.languageDescription}</p>
            </div>
            <div className="flex items-center gap-3">
              <Badge variant="outline">{copy.languageValue}</Badge>
              <LocaleSwitcher locale={locale} />
            </div>
          </div>
          <div className="flex flex-col gap-3 py-4 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h2 className="text-sm font-medium">{copy.appearance}</h2>
              <p className="text-muted-foreground text-sm">{copy.appearanceDescription}</p>
            </div>
            <LayoutControls locale={locale} showLabel />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{copy.securityTitle}</CardTitle>
          <CardDescription>{copy.securityDescription}</CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          <div className="flex flex-col gap-2 py-4 first:pt-0 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <h2 className="text-sm font-medium">{copy.password}</h2>
              <p className="text-muted-foreground max-w-2xl text-sm">{copy.passwordDescription}</p>
            </div>
          </div>
          <div className="border-t py-4">
            <PasswordChangeForm
              copy={{
                currentPassword: copy.currentPassword,
                newPassword: copy.newPassword,
                confirmPassword: copy.confirmPassword,
                passwordRequirements: copy.passwordRequirements,
                changePassword: copy.changePassword,
                changingPassword: copy.changingPassword,
                passwordChanged: copy.passwordChanged,
                passwordMismatch: copy.passwordMismatch,
                currentPasswordInvalid: copy.currentPasswordInvalid,
                newPasswordInvalid: copy.newPasswordInvalid,
                passwordChangeUnavailable: copy.passwordChangeUnavailable,
                passwordChangeMissingCsrf: copy.passwordChangeMissingCsrf,
                passwordSessionExpired: copy.passwordSessionExpired,
                signInAgain: copy.signInAgain,
              }}
            />
          </div>
          <div className="flex flex-col gap-3 py-4 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h2 className="text-sm font-medium">{copy.signOut}</h2>
              <p className="text-muted-foreground text-sm">{copy.signOutDescription}</p>
            </div>
            <LogoutButton
              label={copy.signOut}
              pendingLabel={copy.signingOut}
              errorLabel={copy.signOutError}
              missingCsrfLabel={copy.signOutMissingCsrf}
            />
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
