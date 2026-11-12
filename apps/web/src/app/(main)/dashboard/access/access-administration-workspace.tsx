"use client";

import { useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, dashboardMessages } from "@/lib/i18n/dashboard-locale";
import type { ManageableScopedAccessGrant } from "@/server/auth/dashboard-data.mjs";

import { AccessGrantForm } from "./access-grant-form";
import { AccessGrantMaintenanceForm } from "./access-grant-maintenance-form";

export function AccessAdministrationWorkspace({
  locale,
  initialManageableGrants,
  initialGrantCursor,
  grantListUnavailable,
}: {
  locale: DashboardLocale;
  initialManageableGrants: ManageableScopedAccessGrant[];
  initialGrantCursor: string | null;
  grantListUnavailable: boolean;
}) {
  const copy = dashboardMessages[locale].accessAdministration;
  const [issuedGrant, setIssuedGrant] = useState<{ grantId: string; recordVersion: number } | null>(null);

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{copy.issueTitle}</CardTitle>
          <CardDescription>{copy.issueDescription}</CardDescription>
        </CardHeader>
        <CardContent><AccessGrantForm locale={locale} onGrantIssued={setIssuedGrant} /></CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{copy.maintenanceTitle}</CardTitle>
          <CardDescription>{copy.maintenanceDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          <AccessGrantMaintenanceForm
            locale={locale}
            issuedGrant={issuedGrant}
            manageableGrants={initialManageableGrants}
            initialCursor={initialGrantCursor}
            grantListUnavailable={grantListUnavailable}
          />
        </CardContent>
      </Card>
    </div>
  );
}
