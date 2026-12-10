import { Fragment, type ReactNode } from "react";

import Link from "next/link";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

export type PageCrumb = { readonly label: ReactNode; readonly href?: string };

type PageHeaderProps = {
  readonly locale: DashboardLocale;
  readonly title: ReactNode;
  /** Trail above the title. The last item is the current page and needs no link. */
  readonly breadcrumb?: readonly PageCrumb[];
  /** Status badge and record reference, shown under the title. */
  readonly meta?: ReactNode;
  /** One short sentence about what the page is for. */
  readonly description?: ReactNode;
  /** At most one primary button; secondary actions sit beside it. */
  readonly actions?: ReactNode;
};

/** First element of every dashboard page: breadcrumb, one title, meta, and actions at the end. */
export function PageHeader({ locale, title, breadcrumb, meta, description, actions }: PageHeaderProps) {
  // Owner pick 9 Dec 2026: the header place bar already says where the page is (project, contract, stage), so a page
  // shows only the parent records it can go back to; a plain context line or the current page is not repeated.
  const trail = (breadcrumb ?? []).filter((crumb, index, all) => crumb.href && index < all.length - 1);
  return (
    <header lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="border-b pb-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80 space-y-2">
          {trail.length > 0 ? (
            <Breadcrumb>
              <BreadcrumbList>
                {trail.map((crumb, index) => {
                  const last = index === trail.length - 1;
                  return (
                    <Fragment key={index}>
                      <BreadcrumbItem>
                        <BreadcrumbLink asChild>
                          <Link href={crumb.href ?? "#"} prefetch={false}>
                            {crumb.label}
                          </Link>
                        </BreadcrumbLink>
                      </BreadcrumbItem>
                      {last ? null : <BreadcrumbSeparator className="rtl:rotate-180" />}
                    </Fragment>
                  );
                })}
              </BreadcrumbList>
            </Breadcrumb>
          ) : null}
          <h1 className="text-balance text-[1.75rem] leading-9 font-semibold tracking-tight rtl:tracking-normal">
            {title}
          </h1>
          {meta ? <div className="text-muted-foreground flex flex-wrap items-center gap-3 text-sm">{meta}</div> : null}
          {description ? (
            <p className="text-muted-foreground max-w-3xl text-sm leading-6 text-pretty">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="flex max-w-full flex-wrap gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
