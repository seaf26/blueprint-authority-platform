import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { landingCopy } from "@/lib/i18n/landing-copy";
import { useCasesCopy } from "@/lib/i18n/use-cases-copy";
import { sitePath } from "@/lib/site-paths";

import { Footer } from "../_components/footer";
import { twoDigits } from "../_components/format";
import { PageHero } from "../_components/page-hero";
import { pageMetadata, StructuredData } from "../_components/page-metadata";
import { CallToAction, FigureLabel } from "../_components/section-parts";
import { contactTarget, SiteHeader } from "../_components/site-header";
import styles from "../landing.module.css";
import site from "../site.module.css";
import { CaseSection, RolesBlock } from "./_components/case-section";

async function currentLocale() {
  return resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  const copy = useCasesCopy[locale];
  return pageMetadata({
    path: "/use-cases",
    title: `${copy.metaTitle} | ${APP_CONFIG.name}`,
    description: copy.metaDescription,
    locale,
  });
}

export default async function UseCasesPage() {
  const locale = await currentLocale();
  const shared = landingCopy[locale];
  const copy = useCasesCopy[locale];
  const target = contactTarget(shared);
  const index = [
    { name: shared.pages.home, href: sitePath(locale, "/") },
    { name: shared.pages.features, href: sitePath(locale, "/features") },
    { name: shared.pages.useCases, href: "#top" },
    { name: shared.pages.worksWith, href: sitePath(locale, "/works-with") },
    { name: shared.pages.pricing, href: sitePath(locale, "/plan") },
    ...copy.cases.map((item) => ({ name: item.titleLead.replace(/[,،]$/, ""), href: `#${item.id}` })),
  ];

  // data-landing-page keeps the public pages' font and colours independent from saved dashboard preferences.
  return (
    <div className={styles.landing} data-landing-page>
      <StructuredData
        crumbs={[
          { name: shared.pages.home, path: sitePath(locale, "/") },
          { name: shared.pages.useCases, path: sitePath(locale, "/use-cases") },
        ]}
        description={copy.metaDescription}
      />
      <a className={styles.skip} href="#main">
        {shared.skipToContent}
      </a>
      <div aria-hidden="true" className={styles.ruler} />
      <SiteHeader copy={shared} current="use-cases" locale={locale} target={target} />
      <main id="main">
        <PageHero
          body={copy.hero.body}
          id="use-cases"
          label={copy.hero.label}
          sub={copy.hero.sub}
          titleLead={copy.hero.titleLead}
          titleRest={copy.hero.titleRest}
        />
        <nav aria-label={copy.indexLabel} className={site.caseIndex}>
          <ul className={site.caseIndexList}>
            {copy.cases.map((item, position) => (
              <li key={item.id}>
                <a className={`${styles.link} ${site.caseIndexLink}`} href={`#${item.id}`}>
                  <span className={`${styles.label} ${styles.accent} ${site.caseIndexNumber}`}>
                    {twoDigits(position + 1, locale)}
                  </span>
                  <span className={site.caseIndexTitle}>
                    {item.titleLead} <span className={site.caseIndexRest}>{item.titleRest}</span>
                  </span>
                  <span className={`${styles.label} ${styles.muted} ${site.caseIndexWho}`}>{item.who}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {copy.cases.map((item, position) => (
          <CaseSection
            copy={copy}
            item={item}
            key={item.id}
            locale={locale}
            position={position + 1}
            screen={shared.screen}
          />
        ))}
        <RolesBlock copy={copy.roles} />
        <section aria-labelledby="more-title" className={`${styles.section} ${styles.closing}`}>
          <FigureLabel label={copy.closing.label} sub={copy.closing.sub} />
          <h2 className={styles.mega} id="more-title">
            {copy.closing.titleLead} <span className={styles.second}>{copy.closing.titleRest}</span>
          </h2>
          <div className={site.closingActions}>
            <CallToAction
              target={{ href: sitePath(locale, "/features"), label: copy.closing.action, external: false }}
            />
            <Link
              className={`${styles.label} ${styles.link} ${styles.underlineLink}`}
              href={target.href}
              prefetch={false}
            >
              {target.label}
            </Link>
          </div>
        </section>
      </main>
      <Footer
        copy={shared}
        index={index}
        labels={copy.footer}
        locale={locale}
        sheet={{ title: shared.pages.useCases, number: 3 }}
        target={target}
      />
    </div>
  );
}
