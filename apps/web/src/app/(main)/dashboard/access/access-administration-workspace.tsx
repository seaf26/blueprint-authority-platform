"use client";

import { useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import type { ManageableScopedAccessGrant } from "@/server/auth/dashboard-data.mjs";

import { AccessGrantForm } from "./access-grant-form";
import { AccessGrantMaintenanceForm, type GrantNames } from "./access-grant-maintenance-form";
import { CommitteeAiReviewSwitch } from "./committee-ai-review-switch";
import { GiveRoleForm, type RoleAssignmentOptions } from "./give-role-form";

export function AccessAdministrationWorkspace({
  locale,
  initialManageableGrants,
  initialGrantCursor,
  grantListUnavailable,
  roleOptions,
}: {
  locale: DashboardLocale;
  initialManageableGrants: ManageableScopedAccessGrant[];
  initialGrantCursor: string | null;
  grantListUnavailable: boolean;
  roleOptions: RoleAssignmentOptions | "denied" | "unavailable";
}) {
  const simple = onboardingMessages[locale].giveRole;
  const [issuedGrant, setIssuedGrant] = useState<{ grantId: string; recordVersion: number } | null>(null);
  const names: GrantNames | undefined = typeof roleOptions === "object" ? {
    people: Object.fromEntries(roleOptions.people.map((person) => [person.account_id, person.label])),
    roles: simple.roleNames,
    places: Object.fromEntries(roleOptions.places.map((place) => {
      const id = place.company_id ?? place.contract_id ?? place.tender_id ?? place.project_id;
      const name = place.kind === "company"
        ? simple.placeNames.company.replace("{company}", place.label)
        : place.kind === "project"
          ? place.label
          : (place.kind === "tender" ? simple.placeNames.tender : simple.placeNames.contract)
              .replace("{project}", place.project_label ?? "").replace("{label}", place.label || simple.unnamed);
      return [`${place.kind}:${id}`, name];
    })),
  } : undefined;

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{simple.title}</CardTitle>
          <CardDescription>
            {roleOptions === "denied" ? simple.adminOnlyDescription : roleOptions === "unavailable" ? simple.unavailableDescription : simple.description}
          </CardDescription>
        </CardHeader>
        {typeof roleOptions === "object" ? (
          <CardContent><GiveRoleForm locale={locale} options={roleOptions} held={initialManageableGrants.map((grant) => ({ accountId: grant.targetAccountId, roleId: grant.roleId, scope: grant.scope, grantId: grant.grantId, recordVersion: grant.recordVersion, disciplines: Array.isArray(grant.restrictions?.disciplines) ? (grant.restrictions.disciplines as string[]) : undefined }))} onRoleGiven={setIssuedGrant} /></CardContent>
        ) : null}
      </Card>
      {typeof roleOptions === "object" && typeof roleOptions.committee_ai_review === "boolean" ? (
        <CommitteeAiReviewSwitch locale={locale} initial={roleOptions.committee_ai_review} />
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>{simple.currentTitle}</CardTitle>
          <CardDescription>{simple.currentDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <AccessGrantMaintenanceForm
            locale={locale}
            issuedGrant={issuedGrant}
            manageableGrants={initialManageableGrants}
            initialCursor={initialGrantCursor}
            grantListUnavailable={grantListUnavailable}
            names={names}
          />
        </CardContent>
      </Card>
      <details className="rounded-xl border bg-card p-6">
        <summary className="cursor-pointer font-medium text-sm">{simple.advancedTitle}</summary>
        <p className="mt-2 text-muted-foreground text-sm">{simple.advancedDescription}</p>
        <div className="mt-4"><AccessGrantForm locale={locale} onGrantIssued={setIssuedGrant} /></div>
      </details>
    </div>
  );
}
