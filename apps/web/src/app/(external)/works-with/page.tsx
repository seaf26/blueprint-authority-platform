import { cookies } from "next/headers";
import Link from "next/link";

import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { landingCopy } from "@/lib/i18n/landing-copy";
import { worksWithCopy } from "@/lib/i18n/works-with-copy";
import { sitePath } from "@/lib/site-paths";

import { Footer } from "../_components/footer";
import { PageHero } from "../_components/page-hero";
import { pageMetadata, StructuredData } from "../_components/page-metadata";
import { ScreenFigure } from "../_components/screen-figure";
import { CallToAction, FigureLabel, SectionHead } from "../_components/section-parts";
import { contactTarget, SiteHeader } from "../_components/site-header";
import styles from "../landing.module.css";
import site from "../site.module.css";
import { AssistantPanel, DownloadsPanel, DrawingPanel } from "./_components/sample-panels";
import { ToolSection } from "./_components/tool-section";

async function currentLocale() {
  return resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  const copy = worksWithCopy[locale];
  return pageMetadata({
    path: "/works-with",
    title: `${copy.metaTitle} | ${APP_CONFIG.name}`,
    description: copy.metaDescription,
    locale,
  });
}

export default async function WorksWithPage() {
  const locale = await currentLocale();
  const shared = landingCopy[locale];
  const copy = worksWithCopy[locale];
  const target = contactTarget(shared);
  const visuals = {
    autodesk: <DrawingPanel copy={copy.drawing} sample={copy.sample} />,
    p6: (
      <ScreenFigure
        caption={copy.programme.caption}
        copy={shared.screen}
        figure={copy.programme.figure}
        locale={locale}
        shot="programme"
        viewer={copy.programme.viewer}
      />
    ),
    downloads: <DownloadsPanel copy={copy.downloads} />,
    ai: <AssistantPanel copy={copy.assistant} sample={copy.sample} />,
  };
  const index = [
    { name: shared.pages.home, href: sitePath(locale, "/") },
    { name: shared.pages.features, href: sitePath(locale, "/features") },
    { name: shared.pages.useCases, href: sitePath(locale, "/use-cases") },
    { name: shared.pages.worksWith, href: "#top" },
    { name: shared.pages.pricing, href: sitePath(locale, "/plan") },
    ...copy.tools.map((tool) => ({ name: tool.name, href: `#${tool.id}` })),
  ];

  // data-landing-page keeps the public pages' font and colours independent from saved dashboard preferences.
  return (
    <div className={styles.landing} data-landing-page>
      <StructuredData
        crumbs={[
          { name: shared.pages.home, path: sitePath(locale, "/") },
          { name: shared.pages.worksWith, path: sitePath(locale, "/works-with") },
        ]}
        description={copy.metaDescription}
      />
      <a className={styles.skip} href="#main">
        {shared.skipToContent}
      </a>
      <div aria-hidden="true" className={styles.ruler} />
      <SiteHeader copy={shared} current="works-with" locale={locale} target={target} />
      <main id="main">
        <PageHero
          body={copy.hero.body}
          id="works-with"
          label={copy.hero.label}
          sub={copy.hero.sub}
          titleLead={copy.hero.titleLead}
          titleRest={copy.hero.titleRest}
        />
        <nav aria-label={copy.jumpLabel} className={site.jump}>
          <ul className={site.jumpList}>
            {copy.jump.map((item) => (
              <li key={item.id}>
                <a className={`${styles.link} ${site.jumpLink}`} href={`#${item.id}`}>
                  <span className={site.jumpName}>{item.name}</span>
                  <span className={`${styles.label} ${styles.muted}`}>{item.what}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {copy.tools.map((tool) => (
          <ToolSection copy={copy} key={tool.id} tool={tool} visual={visuals[tool.id]} />
        ))}
        <section aria-label={copy.tools[3]?.name} className={site.rules}>
          <ul className={site.rulesInner}>
            {copy.rules.map((rule) => (
              <li className={site.ruleItem} key={rule.name}>
                <h3 className={site.itemName}>{rule.name}</h3>
                <p className={site.itemBody}>{rule.body}</p>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="more-title" className={`${styles.section} ${styles.anchor}`} id="more">
          <SectionHead
            body={copy.everyday.body}
            id="more"
            label={copy.everyday.label}
            lead={copy.everyday.titleLead}
            rest={copy.everyday.titleRest}
            sub={copy.everyday.sub}
          />
          <div className={site.rules}>
            <ul className={site.rulesInner}>
              {copy.everyday.items.map((item) => (
                <li className={site.ruleItem} key={item.name}>
                  <span className={`${styles.label} ${styles.accent}`}>{item.kind}</span>
                  <h3 className={site.everydayName}>
                    {item.name}
                    {item.soon ? (
                      <span className={`${styles.badge} ${styles.badgeWait} ${site.chip}`}>{copy.soon}</span>
                    ) : null}
                  </h3>
                  <p className={site.itemBody}>{item.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section aria-labelledby="start-title" className={`${styles.section} ${styles.closing}`}>
          <FigureLabel label={copy.closing.label} sub={copy.closing.sub} />
          <h2 className={styles.mega} id="start-title">
            {copy.closing.titleLead} <span className={styles.second}>{copy.closing.titleRest}</span>
          </h2>
          <div className={site.closingActions}>
            <CallToAction
              target={{ href: sitePath(locale, "/features"), label: copy.closing.action, external: false }}
            />
            <Link
              className={`${styles.label} ${styles.link} ${styles.underlineLink}`}
              href={sitePath(locale, "/use-cases")}
              prefetch={false}
            >
              {copy.closing.secondary}
            </Link>
          </div>
        </section>
      </main>
      <Footer
        copy={shared}
        index={index}
        labels={copy.footer}
        locale={locale}
        sheet={{ title: shared.pages.worksWith, number: 4 }}
        target={target}
      />
    </div>
  );
}
