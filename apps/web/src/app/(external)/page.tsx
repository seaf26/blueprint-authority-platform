import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { LocaleSwitcher } from "@/app/(main)/dashboard/_components/header/locale-switcher";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { APP_CONFIG } from "@/config/app-config";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { landingCopy } from "@/lib/i18n/landing-copy";

import { Closing } from "./_components/closing";
import { Footer } from "./_components/footer";
import { Hero } from "./_components/hero";
import { LandingThemeSwitcher } from "./_components/landing-theme-switcher";
import { Principles } from "./_components/principles";
import { Roles } from "./_components/roles";
import { Stages } from "./_components/stages";
import styles from "./landing.module.css";

export const metadata: Metadata = {
  title: { absolute: APP_CONFIG.meta.title },
  description: APP_CONFIG.meta.description,
  alternates: {
    canonical: "/",
  },
};

export default async function Home() {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = landingCopy[locale];

  // Keeps landing-page colors independent from saved dashboard theme presets.
  return (
    <div className={`${styles.landing} min-h-screen bg-background text-foreground`} data-landing-page>
      <a
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:shadow"
        href="#main"
      >
        {copy.skipToContent}
      </a>
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            aria-label={copy.homeLabel}
            className="flex min-w-0 items-center gap-2 font-semibold tracking-tight"
            href="/"
            prefetch={false}
          >
            <BrandMark className="size-6 shrink-0" />
            <span className="truncate">{APP_CONFIG.name}</span>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <LocaleSwitcher locale={locale} />
            <LandingThemeSwitcher labels={copy.theme} />
            <Button asChild className="hidden sm:inline-flex" size="sm">
              <Link href="/auth/v2/login" prefetch={false}>
                {copy.signIn}
              </Link>
            </Button>
          </div>
        </div>
      </header>
      <main className="flex flex-col" id="main">
        <Hero copy={copy.hero} locale={locale} stages={copy.stages} />
        <Stages copy={copy.stages} locale={locale} />
        <Roles copy={copy.roles} />
        <Principles copy={copy.principles} />
        <Closing copy={copy.closing} />
      </main>
      <Footer copy={copy.footer} />
    </div>
  );
}
