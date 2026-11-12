import { cookies } from "next/headers";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";

import { programmeCopy } from "./programme-copy";

export default async function Loading() {
  const jar = await cookies();
  const locale = resolveDashboardLocale(jar.get("ba_locale")?.value);
  return <main lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} aria-busy="true" className="mx-auto flex w-full max-w-5xl flex-col gap-6"><p role="status" className="text-sm text-muted-foreground">{programmeCopy[locale].loading}</p><Card><CardHeader><div className="h-7 w-56 animate-pulse rounded bg-muted motion-reduce:animate-none" /><div className="h-4 w-full max-w-xl animate-pulse rounded bg-muted motion-reduce:animate-none" /></CardHeader><CardContent><div className="h-24 animate-pulse rounded bg-muted motion-reduce:animate-none" /></CardContent></Card><Card><CardHeader><div className="h-6 w-48 animate-pulse rounded bg-muted motion-reduce:animate-none" /></CardHeader><CardContent className="space-y-3"><div className="h-16 animate-pulse rounded bg-muted motion-reduce:animate-none" /><div className="h-16 animate-pulse rounded bg-muted motion-reduce:animate-none" /></CardContent></Card></main>;
}
