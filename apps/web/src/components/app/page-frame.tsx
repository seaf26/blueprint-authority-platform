import type { ReactNode } from "react";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** Vertical stack for a dashboard page: header, optional strip, then cards, with one gap between them. */
export function PageFrame({ children, locale }: { readonly children: ReactNode; readonly locale?: DashboardLocale }) {
  return (
    <div
      className="mx-auto flex w-full max-w-[1200px] flex-col gap-6"
      lang={locale}
      dir={locale ? (locale === "ar" ? "rtl" : "ltr") : undefined}
    >
      {children}
    </div>
  );
}

type PageSectionProps = {
  readonly title: ReactNode;
  /** A status badge or one secondary action at the end of the title row. */
  readonly action?: ReactNode;
  readonly children: ReactNode;
};

/** The one container for page content: one job, one title. Do not nest sections or mix a table and a form. */
export function PageSection({ title, action, children }: PageSectionProps) {
  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle className="text-base font-semibold">{title}</CardTitle>
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
