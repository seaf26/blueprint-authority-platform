"use client";

import { useTransition } from "react";

import { useRouter } from "next/navigation";

import { Languages } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { dashboardMessages } from "@/lib/i18n/dashboard-locale";

import { saveDashboardLocale } from "./locale-actions";

export function LocaleSwitcher({ locale }: { locale: DashboardLocale }) {
  const nextLocale = locale === "en" ? "ar" : "en";
  const label = dashboardMessages[locale].language;
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function switchLocale() {
    startTransition(async () => {
      await saveDashboardLocale(nextLocale);
      router.refresh();
    });
  }

  return (
    <Button aria-label={label} disabled={isPending} onClick={switchLocale} size="sm" type="button" variant="outline">
      <Languages aria-hidden="true" />
      {label}
    </Button>
  );
}
