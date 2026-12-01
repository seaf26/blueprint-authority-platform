import { cookies, headers } from "next/headers";

import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";
import { dashboardMessages, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { onboardingMessages } from "@/lib/i18n/onboarding-copy";
import { previewLoginRoles } from "@/server/auth/preview-login.mjs";

import { LoginForm } from "../../_components/login-form";
import { PreviewLoginButtons } from "../../_components/preview-login-buttons";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = dashboardMessages[locale].loginPage;
  return {
    title: `${copy.title} — ${APP_CONFIG.name}`,
    description: copy.metadataDescription,
    alternates: {
      canonical: "/auth/v2/login",
    },
  };
}

export default async function LoginV2() {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const previewRoles = previewLoginRoles(process.env, headerStore.get("host"));
  const copy = dashboardMessages[locale].loginPage;

  return (
    <main
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="mx-auto flex w-full flex-col justify-center space-y-8 sm:w-[350px]"
    >
      <div className="space-y-2 text-center">
        <h1 className="text-3xl font-medium">{copy.title}</h1>
        <p className="text-muted-foreground text-sm">{copy.description}</p>
      </div>
      <LoginForm copy={copy} />
      <p className="-mt-4 text-center text-sm">
        <a href="/auth/v2/forgot-password" className="underline underline-offset-4">
          {onboardingMessages[locale].publicPages.forgotLink}
        </a>
      </p>
      <PreviewLoginButtons copy={dashboardMessages[locale].localPreviewLogin} roles={previewRoles} />
    </main>
  );
}
