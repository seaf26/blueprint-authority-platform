"use client";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";
import { useDocumentLocale } from "@/lib/i18n/use-document-locale";

export function DashboardModuleError({ reset }: { error: unknown; reset: () => void }) {
  const locale = useDocumentLocale();

  const copy = dashboardMessages[locale].nav;
  return (
    <div
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="mx-auto w-full max-w-5xl space-y-4"
      role="alert"
    >
      <Card>
        <CardHeader>
          <CardTitle>{copy.workspaceErrorTitle}</CardTitle>
          <CardDescription>{copy.workspaceErrorDescription}</CardDescription>
        </CardHeader>
      </Card>
      <Button variant="outline" onClick={reset}>
        {copy.retryWorkspace}
      </Button>
    </div>
  );
}
