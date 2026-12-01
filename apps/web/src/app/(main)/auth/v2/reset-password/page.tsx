import { cookies } from "next/headers";

import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";

import { OnboardingForm } from "../../_components/onboarding-form";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${onboardingMessages[locale].publicPages.reset.title} — ${APP_CONFIG.name}`, robots: { index: false, follow: false } };
}

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; email?: string }> }) {
  const [{ token, email }, cookieStore] = await Promise.all([searchParams, cookies()]);
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  return (
    <main lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto flex w-full flex-col justify-center space-y-8 sm:w-[350px]">
      <OnboardingForm
        mode="reset-password"
        copy={onboardingMessages[locale]}
        token={typeof token === "string" ? token : undefined}
        email={typeof email === "string" ? email : undefined}
      />
    </main>
  );
}
