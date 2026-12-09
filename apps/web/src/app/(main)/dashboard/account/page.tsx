import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { permissionName, roleName } from "@/lib/i18n/permission-names";
import { signatureCopy } from "@/lib/signature/signature-image";
import { currentAccessGrants, currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

import { LayoutControls } from "../_components/header/layout-controls";
import { LocaleSwitcher } from "../_components/header/locale-switcher";
import { parseDailyDigestPreference, sendTimeLabel } from "./_components/daily-digest.mjs";
import { DailyDigestSwitch } from "./_components/daily-digest-switch";
import { LogoutButton } from "./_components/logout-button";
import { PasswordChangeForm } from "./_components/password-change-form";
import { parseTwoStepStatus } from "./_components/two-step.mjs";
import { TwoStepSettings } from "./_components/two-step-settings";
import { type SavedSignature, SignaturePad } from "./_components/signature-pad";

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
      <PageFrame locale={locale}>
        <PageHeader locale={locale} title={copy.title} description={copy.description} />
        <Card>
          <CardHeader>
            <CardTitle>{copy.accountUnavailable}</CardTitle>
            <CardDescription>{copy.accountUnavailableDescription}</CardDescription>
          </CardHeader>
        </Card>
      </PageFrame>
    );
  }

  const customer = result.customer;
  const [accessResult, digestResult, signatureResult, twoStepResult] = await Promise.all([
    currentAccessGrants(handle),
    // Stitch daily digest; owner decision 2026-12-06: each person turns it on for themselves.
    onboardingSessionRequest(handle, "GET", "/api/v1/me/daily-digest"),
    // Owner request 2026-12-09: each person's own signature for printed forms.
    onboardingSessionRequest(handle, "GET", "/api/v1/me/signature"),
    // Spec 349: two-step sign-in; an API without it answers an error and the card is simply left out.
    onboardingSessionRequest(handle, "GET", "/api/v1/me/two-step"),
  ]);
  const twoStep = twoStepResult.status === "ok" ? parseTwoStepStatus(twoStepResult.data) : null;
  const signature = signatureResult.status === "ok" ? (signatureResult.data as SavedSignature | null) : null;
  const signatureText = signatureCopy[locale];
  const digest = digestResult.status === "ok" ? parseDailyDigestPreference(digestResult.data) : null;
  const formatAccessDate = (value: string) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(new Date(value));

  return (
    <PageFrame locale={locale}>
      <PageHeader locale={locale} title={copy.title} description={copy.description} />

      <Card>
        <CardHeader>
          <CardTitle>{copy.companyAccount}</CardTitle>
          <CardDescription>{copy.companyAccountDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="divide-y text-sm">
            <div className="grid gap-1 py-3 sm:grid-cols-[minmax(12rem,1fr)_2fr] sm:gap-4">
              <dt className="text-muted-foreground">{copy.accountName}</dt>
              <dd className="font-medium">
                <bdi dir="auto">{customer.label}</bdi>
              </dd>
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
          <CardTitle>{copy.accessTitle}</CardTitle>
          <CardDescription>{copy.accessDescription}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {accessResult.status !== "ready" ? (
            <p className="text-muted-foreground text-sm" role="status">
              {copy.accessUnavailable}
            </p>
          ) : accessResult.grants.length === 0 ? (
            <p className="text-muted-foreground text-sm">{copy.noCurrentGrants}</p>
          ) : (
            <ul className="divide-y">
              {accessResult.grants.map((grant) => {
                const scopeValues = Object.entries(grant.scope).filter(
                  ([key, value]) => key !== "kind" && value !== null,
                );
                return (
                  <li key={grant.grantId} className="space-y-3 py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium" title={grant.roleId}>
                        <bdi dir="auto">{roleName(grant.roleId, locale)}</bdi>
                      </span>
                      <Badge variant="outline">{copy.currentGrant}</Badge>
                    </div>
                    <p className="text-sm">
                      <span className="text-muted-foreground">{copy.accessScope}: </span>
                      {copy.accessScopeKinds[grant.scope.kind]}
                      {scopeValues.map(([key, value]) => (
                        <span key={key}>
                          {" "}
                          · <bdi dir="ltr">{value}</bdi>
                        </span>
                      ))}
                    </p>
                    <fieldset className="flex flex-wrap gap-2">
                      <legend className="sr-only">{copy.accessPermissions}</legend>
                      {grant.permissionIds.map((permission) => (
                        <Badge key={permission} variant="secondary" title={permission}>
                          <bdi dir="auto">{permissionName(permission, locale)}</bdi>
                        </Badge>
                      ))}
                    </fieldset>
                    <p className="text-muted-foreground text-xs">
                      {copy.accessEffectiveUntil}:{" "}
                      <time dir="ltr" dateTime={grant.effectiveUntil}>
                        {formatAccessDate(grant.effectiveUntil)} {copy.accessTimeZone}
                      </time>
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-muted-foreground text-xs">{copy.accessCaveat}</p>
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
          <div className="flex flex-col gap-3 py-4 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
            <div className="max-w-2xl space-y-1">
              <h2 className="text-sm font-medium">{copy.dailyDigest}</h2>
              <p className="text-muted-foreground text-sm">
                {copy.dailyDigestDescription.replace("{time}", sendTimeLabel(digest?.sendHour ?? 8, locale))}
              </p>
              <p className="text-muted-foreground text-xs">{copy.dailyDigestPrivacy}</p>
              {digest && !digest.emailOnFile ? (
                <p className="text-muted-foreground text-xs">{copy.dailyDigestNoEmail}</p>
              ) : null}
            </div>
            {digest ? (
              <DailyDigestSwitch locale={locale} initial={digest} />
            ) : (
              <p className="text-muted-foreground text-sm" role="status">
                {copy.dailyDigestUnavailable}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card id="signature">
        <CardHeader>
          <CardTitle>{signatureText.title}</CardTitle>
          <CardDescription>{signatureText.description}</CardDescription>
        </CardHeader>
        <CardContent>
          <SignaturePad locale={locale} initial={signature} />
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
              <p className="max-w-2xl text-muted-foreground text-sm">{copy.passwordDescription}</p>
            </div>
          </div>
          <div className="py-4">
            <PasswordChangeForm locale={locale} />
          </div>
          {twoStep ? (
            <div className="py-4">
              <TwoStepSettings locale={locale} initial={twoStep} />
            </div>
          ) : null}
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
    </PageFrame>
  );
}
