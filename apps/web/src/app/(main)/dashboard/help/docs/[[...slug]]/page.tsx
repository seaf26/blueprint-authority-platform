import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { DocsView } from "@/components/docs/docs-view";
import { DOC_COPY, docPage } from "@/lib/docs";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";

type Props = { params: Promise<{ slug?: string[] }> };

async function request({ params }: Props) {
  const [{ slug = [] }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const page = slug.length > 1 ? null : docPage(locale, slug[0] ?? "introduction", true);
  return { locale, page };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { locale, page } = await request(props);
  return { title: `${page?.title ?? DOC_COPY[locale].title} | Blueprint Authority` };
}

/** The website's documentation with much more detail, for signed-in readers. It shows no project data. */
export default async function SystemDocsPage(props: Props) {
  const { locale, page } = await request(props);
  if (!page) notFound();

  return (
    <PageFrame locale={locale}>
      <DocsView basePath="/dashboard/help/docs" full locale={locale} page={page} />
    </PageFrame>
  );
}
