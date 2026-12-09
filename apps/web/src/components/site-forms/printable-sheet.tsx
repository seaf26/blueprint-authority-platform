"use client";

import { type ReactNode, useEffect, useState } from "react";

import Link from "next/link";

import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { siteFormsCopy } from "@/lib/site/forms/site-forms";

/**
 * Print page frame for a paper form: Print and Back buttons, an on-screen preview, and a copy placed directly in
 * <body> so print shows only the sheet (see styles/print-forms.css).
 */
export function PrintableSheet({
  locale,
  backHref,
  failed,
  children,
}: {
  locale: DashboardLocale;
  backHref: string;
  failed: string | null;
  children: ReactNode;
}) {
  const copy = siteFormsCopy[locale];
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dir = locale === "ar" ? "rtl" : "ltr";

  if (failed) {
    return (
      <div lang={locale} dir={dir} className="p-4 md:p-6">
        <Card>
          <CardHeader>
            <CardTitle>{copy.print}</CardTitle>
            <CardDescription>{failed}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }
  return (
    <div lang={locale} dir={dir} className="flex flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => window.print()}>
          {copy.print}
        </Button>
        <Button asChild variant="outline">
          <Link href={backHref}>{copy.back}</Link>
        </Button>
        <p className="text-muted-foreground text-sm">{copy.printHint}</p>
      </div>
      <div className="form-paper-preview">{children}</div>
      {mounted ? createPortal(<div data-form-print-root>{children}</div>, document.body) : null}
    </div>
  );
}
