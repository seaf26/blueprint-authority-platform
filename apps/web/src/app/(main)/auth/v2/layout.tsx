import type { ReactNode } from "react";

import { cookies } from "next/headers";

import { BrandMark } from "@/components/brand-mark";
import { Separator } from "@/components/ui/separator";
import { APP_CONFIG } from "@/config/app-config";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";

/** Side-panel wording on the sign-in screens. Draft product wording: replace with the owner's own text when it exists. */
const PANEL_COPY = {
  en: {
    tagline: "From design to payment, in one place.",
    teamTitle: "One record for the whole project team",
    teamBody:
      "Owners, consultants and contractors work on the same project, and each person sees only what their role allows.",
    accessTitle: "Need access?",
    accessBody: "Accounts are created by invitation. Ask your company administrator to invite you.",
  },
  ar: {
    tagline: "من التصميم إلى الدفع، في مكان واحد.",
    teamTitle: "سجل واحد لفريق المشروع بالكامل",
    teamBody: "يعمل الملاك والاستشاريون والمقاولون على المشروع نفسه، ويرى كل شخص ما يسمح به دوره فقط.",
    accessTitle: "تحتاج إلى صلاحية؟",
    accessBody: "تُنشأ الحسابات بدعوة. اطلب من مسؤول شركتك أن يدعوك.",
  },
} as const;

export default async function Layout({ children }: Readonly<{ children: ReactNode }>) {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = PANEL_COPY[locale];

  return (
    <main>
      <div className="grid h-dvh justify-center p-2 lg:grid-cols-2">
        <div
          className="relative order-2 hidden h-full rounded-3xl bg-primary lg:flex"
          lang={locale}
          dir={locale === "ar" ? "rtl" : "ltr"}
        >
          <div className="absolute top-10 space-y-1 px-10 text-primary-foreground">
            <BrandMark className="size-10" />
            <h1 className="font-medium text-2xl">{APP_CONFIG.name}</h1>
            <p className="text-sm">{copy.tagline}</p>
          </div>

          <div className="absolute bottom-10 flex w-full justify-between px-10">
            <div className="flex-1 space-y-1 text-primary-foreground">
              <h2 className="font-medium">{copy.teamTitle}</h2>
              <p className="text-sm">{copy.teamBody}</p>
            </div>
            <Separator orientation="vertical" className="mx-3 h-auto!" />
            <div className="flex-1 space-y-1 text-primary-foreground">
              <h2 className="font-medium">{copy.accessTitle}</h2>
              <p className="text-sm">{copy.accessBody}</p>
            </div>
          </div>
        </div>
        <div className="relative order-1 flex h-full">{children}</div>
      </div>
    </main>
  );
}
