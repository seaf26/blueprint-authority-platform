import type { ReactNode } from "react";

import { PageHeader } from "@/components/app/page-header";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

type WorkspaceHeaderProps = {
  readonly locale: DashboardLocale;
  readonly title: ReactNode;
  readonly description: ReactNode;
  readonly action?: ReactNode;
  /** Small context line above the title (module and record). Shown as the page's breadcrumb line. */
  readonly eyebrow?: ReactNode;
};

/** Page header used by module pages. A thin wrapper over the shared PageHeader so every page has the same shape. */
export function WorkspaceHeader({ locale, title, description, action, eyebrow }: WorkspaceHeaderProps) {
  return (
    <PageHeader
      locale={locale}
      title={title}
      description={description}
      actions={action}
      breadcrumb={eyebrow ? [{ label: eyebrow }] : undefined}
    />
  );
}
