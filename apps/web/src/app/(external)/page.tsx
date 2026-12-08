import { cookies } from "next/headers";

import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { landingCopy } from "@/lib/i18n/landing-copy";

import { Closing } from "./_components/closing";
import { Evidence } from "./_components/evidence";
import { Footer } from "./_components/footer";
import { Hero } from "./_components/hero";
import { Languages } from "./_components/languages";
import { Manifesto } from "./_components/manifesto";
import { OnSite } from "./_components/on-site";
import { Platform } from "./_components/platform";
import { Roles } from "./_components/roles";
import { contactTarget, SiteHeader } from "./_components/site-header";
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
  const target = contactTarget(copy);
  const index = [
    { name: copy.pages.home, href: "#top" },
    { name: copy.nav.platform, href: "#platform" },
    { name: copy.nav.roles, href: "#roles" },
    { name: copy.nav.evidence, href: "#evidence" },
    { name: copy.nav.site, href: "#site" },
    { name: copy.pages.features, href: "/features" },
    { name: copy.pages.useCases, href: "/use-cases" },
    { name: copy.pages.worksWith, href: "/works-with" },
    { name: copy.footer.contactLink, href: "#demo" },
  ];

  // data-landing-page keeps this page's font and colours independent from saved dashboard preferences.
  return (
    <div className={styles.landing} data-landing-page>
      <a className={styles.skip} href="#main">
        {copy.skipToContent}
      </a>
      <div aria-hidden="true" className={styles.ruler} />
      <SiteHeader copy={copy} current="home" locale={locale} target={target} />
      <main id="main">
        <Hero copy={copy} locale={locale} target={target} />
        <Manifesto copy={copy.manifesto} />
        <Platform copy={copy} locale={locale} />
        <Roles copy={copy.roles} locale={locale} />
        <Evidence copy={copy} locale={locale} />
        <OnSite copy={copy} />
        <Languages copy={copy.languages} />
        <Closing copy={copy.closing} />
      </main>
      <Footer copy={copy} index={index} locale={locale} sheet={{ title: copy.pages.home, number: 1 }} target={target} />
    </div>
  );
}
