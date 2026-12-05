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
      {/* The text keeps at least 20rem; when the buttons do not fit beside it they wrap onto their own row. */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80 space-y-2">
          {eyebrow ? (
            <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">{eyebrow}</p>
          ) : null}
          <div className="space-y-1">
            <h1 className="text-balance font-semibold text-2xl tracking-tight">{title}</h1>
            <div className="text-muted-foreground max-w-3xl text-sm leading-6 text-pretty">{description}</div>
          </div>
        </div>
        {action ? <div className="flex max-w-full flex-wrap gap-2">{action}</div> : null}
      </div>
    </header>
  );
}
