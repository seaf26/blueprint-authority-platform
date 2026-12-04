import { cookies } from "next/headers";

import { Skeleton } from "@/components/ui/skeleton";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";

/** Grey outline of a typical workspace page: title block, summary cards and a list. Decorative only. */
export function PageLoadingSkeleton({ className }: { className?: string }) {
  const bar = "motion-reduce:animate-none";
  return (
    <div aria-hidden="true" className={`space-y-6 ${className ?? ""}`}>
      <div className="space-y-3 border-b pb-5 sm:pb-6">
        <Skeleton className={`h-7 w-56 max-w-full ${bar}`} />
        <Skeleton className={`h-4 w-[28rem] max-w-full ${bar}`} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Skeleton className={`h-24 rounded-xl ${bar}`} />
        <Skeleton className={`h-24 rounded-xl ${bar}`} />
        <Skeleton className={`h-24 rounded-xl ${bar}`} />
      </div>
      <div className="space-y-3 rounded-xl border p-4">
        <Skeleton className={`h-5 w-40 ${bar}`} />
        <Skeleton className={`h-12 ${bar}`} />
        <Skeleton className={`h-12 ${bar}`} />
        <Skeleton className={`h-12 ${bar}`} />
      </div>
    </div>
  );
}

export async function DashboardLoadingState() {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = dashboardMessages[locale].nav;

  return (
    <div
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="mx-auto w-full max-w-5xl space-y-4 duration-300 animate-in fade-in-0 motion-reduce:animate-none"
      role="status"
      aria-busy="true"
    >
      <div className="space-y-0.5">
        <p className="font-medium text-muted-foreground text-sm">{copy.loadingWorkspaceTitle}</p>
        <p className="sr-only">{copy.loadingWorkspaceDescription}</p>
      </div>
      <PageLoadingSkeleton />
    </div>
  );
}
