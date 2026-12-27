import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import type { Metadata } from "next";

import { DocsView } from "@/components/docs/docs-view";
import { APP_CONFIG } from "@/config/app-config";
import { DOC_COPY, docPage } from "@/lib/docs";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { landingCopy } from "@/lib/i18n/landing-copy";
import { sitePath } from "@/lib/site-paths";

import { Footer } from "../../_components/footer";
import { pageMetadata, StructuredData } from "../../_components/page-metadata";
import { contactTarget, SiteHeader, sitePages } from "../../_components/site-header";
import styles from "../../landing.module.css";

type Props = { params: Promise<{ slug?: string[] }> };

async function request({ params }: Props) {
  const [{ slug = [] }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const page = slug.length > 1 ? null : docPage(locale, slug[0] ?? "introduction");
  const path = slug.length ? `/docs/${slug[0]}` : "/docs";
  return { locale, page, path };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { locale, page, path } = await request(props);
  if (!page) return {};
  return pageMetadata({
    path,
    title: `${page.title} | ${DOC_COPY[locale].title} | ${APP_CONFIG.name}`,
    description: DOC_COPY[locale].description,
    locale,
  });
}

export default async function DocsPage(props: Props) {
  const { locale, page, path } = await request(props);
  if (!page) notFound();
  const shared = landingCopy[locale];
  const copy = DOC_COPY[locale];
  const target = contactTarget(shared);

  return (
    <div className={styles.landing} data-landing-page>
      <StructuredData
        crumbs={[
          { name: shared.pages.home, path: sitePath(locale, "/") },
          { name: copy.title, path: sitePath(locale, "/docs") },
        ]}
        description={copy.description}
      />
      <a className={styles.skip} href="#main">
        {shared.skipToContent}
      </a>
      <SiteHeader copy={shared} current="docs" locale={locale} target={target} />
      <main className="px-(--gutter) py-10" id="main" key={path}>
        <DocsView basePath={sitePath(locale, "/docs")} locale={locale} page={page} menuTop="lg:top-28" />
      </main>
      <Footer
        copy={shared}
        index={sitePages(shared, locale)}
        locale={locale}
        sheet={{ title: copy.title, number: 6 }}
        target={target}
      />
    </div>
  );
}
