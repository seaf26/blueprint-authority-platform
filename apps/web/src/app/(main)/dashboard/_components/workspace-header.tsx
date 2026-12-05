import type { ReactNode } from "react";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

type WorkspaceHeaderProps = {
  readonly locale: DashboardLocale;
  readonly title: ReactNode;
  readonly description: ReactNode;
  readonly action?: ReactNode;
  /** Small label line above the title (module and record), as in the Stitch page pattern. */
  readonly eyebrow?: ReactNode;
};

export function WorkspaceHeader({ locale, title, description, action, eyebrow }: WorkspaceHeaderProps) {
  return (
    <header lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="border-b pb-5 sm:pb-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-2">
          {eyebrow ? (
            <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">{eyebrow}</p>
          ) : null}
          <div className="space-y-1">
            <h1 className="text-balance font-semibold text-2xl tracking-tight">{title}</h1>
            <div className="text-muted-foreground max-w-3xl text-sm leading-6 text-pretty">{description}</div>
          </div>
        </div>
        {action ? <div className="flex shrink-0 flex-wrap gap-2">{action}</div> : null}
      </div>
    </header>
  );
}
