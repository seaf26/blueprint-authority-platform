import { cookies } from "next/headers";

import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { featuresCopy } from "@/lib/i18n/features-copy";
import { landingCopy } from "@/lib/i18n/landing-copy";
import { sitePath } from "@/lib/site-paths";

import { Footer } from "../_components/footer";
import { formatPlural, twoDigits } from "../_components/format";
import { PageHero } from "../_components/page-hero";
import { pageMetadata, StructuredData } from "../_components/page-metadata";
import { CallToAction, FigureLabel } from "../_components/section-parts";
import { contactTarget, SiteHeader } from "../_components/site-header";
import styles from "../landing.module.css";
import site from "../site.module.css";
import { FeatureGroupSection } from "./_components/feature-group";
import { Roadmap, ToolsBand } from "./_components/tools-and-roadmap";

async function currentLocale() {
  return resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  const copy = featuresCopy[locale];
  return pageMetadata({
    path: "/features",
    title: `${copy.metaTitle} | ${APP_CONFIG.name}`,
    description: copy.metaDescription,
    locale,
  });
}

export default async function FeaturesPage() {
  const locale = await currentLocale();
  const shared = landingCopy[locale];
  const copy = featuresCopy[locale];
  const target = contactTarget(shared);
  const total = copy.groups.reduce((sum, group) => sum + group.features.length, 0);
  const index = [
    { name: shared.pages.home, href: sitePath(locale, "/") },
    { name: shared.pages.features, href: "#top" },
    { name: shared.pages.useCases, href: sitePath(locale, "/use-cases") },
    { name: shared.pages.worksWith, href: sitePath(locale, "/works-with") },
    { name: shared.pages.pricing, href: sitePath(locale, "/plan") },
    ...copy.groups.map((group) => ({ name: group.name, href: `#${group.id}` })),
  ];

  // data-landing-page keeps the public pages' font and colours independent from saved dashboard preferences.
  return (
    <div className={styles.landing} data-landing-page>
      <StructuredData
        crumbs={[
          { name: shared.pages.home, path: sitePath(locale, "/") },
          { name: shared.pages.features, path: sitePath(locale, "/features") },
        ]}
        description={copy.metaDescription}
      />
      <a className={styles.skip} href="#main">
        {shared.skipToContent}
      </a>
      <div aria-hidden="true" className={styles.ruler} />
      <SiteHeader copy={shared} current="features" locale={locale} target={target} />
      <main id="main">
        <PageHero
          body={copy.hero.body}
          id="features"
          label={copy.hero.label}
          sub={copy.hero.sub.replace("{features}", formatPlural(total, copy.featureCount, locale))}
          titleLead={copy.hero.titleLead}
          titleRest={copy.hero.titleRest}
        />
        <nav aria-label={copy.jumpLabel} className={site.jump}>
          <ul className={site.jumpList}>
            {copy.groups.map((group, position) => (
              <li key={group.id}>
                <a className={`${styles.link} ${site.jumpLink}`} href={`#${group.id}`}>
                  <span className={`${styles.label} ${styles.accent}`}>{twoDigits(position + 1, locale)}</span>
                  <span className={site.jumpName}>{group.name}</span>
                  <span className={`${styles.label} ${styles.muted}`}>
                    {formatPlural(group.features.length, copy.featureCount, locale)}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {copy.groups.map((group, position) => (
          <FeatureGroupSection
            copy={copy}
            group={group}
            key={group.id}
            locale={locale}
            position={position + 1}
            screen={shared.screen}
          />
        ))}
        <ToolsBand copy={copy} locale={locale} screen={shared.screen} />
        <Roadmap copy={copy} locale={locale} />
        <section aria-labelledby="start-title" className={`${styles.section} ${styles.closing}`}>
          <FigureLabel label={copy.closing.label} sub={copy.closing.sub} />
          <h2 className={styles.mega} id="start-title">
            {copy.closing.titleLead} <span className={styles.second}>{copy.closing.titleRest}</span>
          </h2>
          <div className={site.closingActions}>
            <CallToAction target={target} />
          </div>
        </section>
      </main>
      <Footer
        copy={shared}
        index={index}
        labels={copy.footer}
        locale={locale}
        sheet={{ title: shared.pages.features, number: 2 }}
        target={target}
      />
    </div>
  );
}
