import type { DashboardLocale } from "./dashboard-locale";
import { dashboardMessages } from "./dashboard-locale";

export function ProjectTimeZoneNote({
  locale,
  timeZone,
  className = "text-muted-foreground text-sm",
}: {
  locale: DashboardLocale;
  timeZone: string;
  className?: string;
}) {
  const [before, after = ""] = dashboardMessages[locale].projectTimeZoneInput.split("{timeZone}");
  return (
    <p className={className} lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      {before}
      <bdi dir="ltr">{timeZone}</bdi>
      {after}
    </p>
  );
}
