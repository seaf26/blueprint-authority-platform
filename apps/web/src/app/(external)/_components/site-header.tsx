import Link from "next/link";

import { BrandMark } from "@/components/brand-mark";
import { APP_CONFIG } from "@/config/app-config";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { LandingCopy } from "@/lib/i18n/landing-copy";
import { sitePath } from "@/lib/site-paths";

import styles from "../landing.module.css";
import { twoDigits } from "./format";
import { LandingLocaleButton } from "./landing-locale-button";
import type { ContactTarget } from "./section-parts";
import { SiteMenu } from "./site-menu";

export const SIGN_IN = "/auth/v2/login";

export type SitePage = "home" | "features" | "use-cases" | "works-with" | "security" | "plan" | "docs";

/** The public website's pages, in menu order. Add a page here once it is built. */
export function sitePages(
  copy: LandingCopy,
  locale: DashboardLocale = "en",
): { id: SitePage; name: string; href: string }[] {
  return [
    { id: "home", name: copy.pages.home, href: sitePath(locale, "/") },
    { id: "features", name: copy.pages.features, href: sitePath(locale, "/features") },
    { id: "use-cases", name: copy.pages.useCases, href: sitePath(locale, "/use-cases") },
    { id: "works-with", name: copy.pages.worksWith, href: sitePath(locale, "/works-with") },
    { id: "security", name: copy.pages.security, href: sitePath(locale, "/security") },
    { id: "plan", name: copy.pages.pricing, href: sitePath(locale, "/plan") },
    { id: "docs", name: copy.pages.docs, href: sitePath(locale, "/docs") },
  ];
}

/** Until a contact address is configured, the main button leads to sign-in instead of an email nobody receives. */
export function contactTarget(copy: LandingCopy): ContactTarget {
  const { email } = APP_CONFIG.contact;
  return email
    ? {
        href: `mailto:${email}?subject=${encodeURIComponent(copy.demoSubject)}`,
        label: copy.bookDemo,
        external: true,
      }
    : { href: SIGN_IN, label: copy.signIn, external: false };
}

export function SiteHeader({
  copy,
  locale,
  target,
  current,
}: {
  copy: LandingCopy;
  locale: DashboardLocale;
  target: ContactTarget;
  current: SitePage;
}) {
  const otherLocale = locale === "en" ? "ar" : "en";
  return (
    <header className={styles.header}>
      <Link
        aria-label={copy.homeLabel}
        className={styles.brand}
        href={sitePath(locale, "/")}
        lang="en"
        prefetch={false}
      >
        <BrandMark className="size-[22px] shrink-0" />
        {APP_CONFIG.name}
      </Link>
      <SiteMenu closeLabel={copy.nav.closeMenu} menuLabel={copy.nav.menu}>
        <nav aria-label={copy.nav.label} className={styles.nav}>
          {sitePages(copy, locale).map((page, index) => (
            <Link
              aria-current={page.id === current ? "page" : undefined}
              className={`${styles.label} ${styles.link} ${styles.navLink}`}
              href={page.href}
              key={page.id}
              prefetch={false}
            >
              {page.name} <sup className={styles.navNumber}>{twoDigits(index, locale)}</sup>
            </Link>
          ))}
        </nav>
        <div className={styles.headerActions}>
          <LandingLocaleButton className={styles.localeButton} label={copy.otherLanguage.action} target={otherLocale}>
            {copy.otherLanguage.name}
          </LandingLocaleButton>
          {target.external ? (
            <>
              <Link className={`${styles.label} ${styles.link} ${styles.headerLink}`} href={SIGN_IN} prefetch={false}>
                {copy.signIn}
              </Link>
              <a className={`${styles.label} ${styles.outlineLink}`} href={target.href}>
                {target.label}
              </a>
            </>
          ) : (
            <Link className={`${styles.label} ${styles.outlineLink}`} href={SIGN_IN} prefetch={false}>
              {copy.signIn}
            </Link>
          )}
        </div>
      </SiteMenu>
    </header>
  );
}
