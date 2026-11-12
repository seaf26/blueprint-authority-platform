"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";

export function DashboardModuleError({ retry }: { error: unknown; reset: () => void; retry: () => void }) {
  const [locale, setLocale] = useState<"en" | "ar">("en");
  useEffect(() => {
    if (document.cookie.split(";").some((item) => item.trim() === "ba_locale=ar")) setLocale("ar");
  }, []);

  const copy = dashboardMessages[locale].nav;
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto w-full max-w-5xl space-y-4" role="alert">
      <Card>
        <CardHeader>
          <CardTitle>{copy.workspaceErrorTitle}</CardTitle>
          <CardDescription>{copy.workspaceErrorDescription}</CardDescription>
        </CardHeader>
      </Card>
      <Button variant="outline" onClick={retry}>{copy.retryWorkspace}</Button>
    </div>
  );
}
