import { cookies } from "next/headers";

import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { landingCopy } from "@/lib/i18n/landing-copy";
import { securityCopy } from "@/lib/i18n/security-copy";
import { sitePath } from "@/lib/site-paths";

import { Footer } from "../_components/footer";
import { PageHero } from "../_components/page-hero";
import { pageMetadata, StructuredData } from "../_components/page-metadata";
import { SectionHead } from "../_components/section-parts";
import { contactTarget, SiteHeader } from "../_components/site-header";
import styles from "../landing.module.css";
import site from "../site.module.css";

async function currentLocale() {
  return resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  const copy = securityCopy[locale];
  return pageMetadata({
    path: "/security",
    title: `${copy.metaTitle} | ${APP_CONFIG.name}`,
    description: copy.metaDescription,
    locale,
  });
}

/** Spec 349: plain facts about what is built; no badges and no certificate until one exists. */
export default async function SecurityPage() {
  const locale = await currentLocale();
  const shared = landingCopy[locale];
  const copy = securityCopy[locale];
  const target = contactTarget(shared);
  const index = [
    { name: shared.pages.home, href: sitePath(locale, "/") },
    { name: shared.pages.features, href: sitePath(locale, "/features") },
    { name: shared.pages.useCases, href: sitePath(locale, "/use-cases") },
    { name: shared.pages.worksWith, href: sitePath(locale, "/works-with") },
    { name: shared.pages.security, href: "#top" },
    { name: shared.pages.pricing, href: sitePath(locale, "/plan") },
  ];
  const groups = [
    { id: "built", head: copy.builtHead, items: copy.built },
    { id: "not-yet", head: copy.notYetHead, items: copy.notYet },
  ];

  return (
    <div className={styles.landing} data-landing-page>
      <StructuredData
        crumbs={[
          { name: shared.pages.home, path: sitePath(locale, "/") },
          { name: shared.pages.security, path: sitePath(locale, "/security") },
        ]}
        description={copy.metaDescription}
      />
      <a className={styles.skip} href="#main">
        {shared.skipToContent}
      </a>
      <div aria-hidden="true" className={styles.ruler} />
      <SiteHeader copy={shared} current="security" locale={locale} target={target} />
      <main id="main">
        <PageHero
          body={copy.hero.body}
          id="security"
          label={copy.hero.label}
          sub={copy.hero.sub}
          titleLead={copy.hero.titleLead}
          titleRest={copy.hero.titleRest}
        />
        {groups.map((group) => (
          <section
            aria-labelledby={`${group.id}-title`}
            className={`${styles.section} ${styles.anchor}`}
            id={group.id}
            key={group.id}
          >
            <SectionHead
              body={group.head.body}
              id={group.id}
              label={group.head.label}
              lead={group.head.lead}
              rest={group.head.rest}
              sub={group.head.sub}
            />
            <div className={site.rules}>
              <ul className={site.rulesInner}>
                {group.items.map((item) => (
                  <li className={site.ruleItem} key={item.name}>
                    <h3 className={site.itemName}>{item.name}</h3>
                    <p className={site.itemBody}>{item.body}</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ))}
        <p className={`${site.itemBody} ${styles.section}`}>{copy.note}</p>
      </main>
      <Footer
        copy={shared}
        index={index}
        labels={copy.footer}
        locale={locale}
        sheet={{ title: shared.pages.security, number: 5 }}
        target={target}
      />
    </div>
  );
}
