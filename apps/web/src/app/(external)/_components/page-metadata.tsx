import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { sitePath } from "@/lib/site-paths";

/**
 * Search and share details for one public page: its own title, description and address,
 * also used for link previews (Open Graph and X cards). `path` is the English address.
 */
export function pageMetadata({
  path,
  title,
  description,
  locale,
}: {
  path: string;
  title: string;
  description: string;
  locale: DashboardLocale;
}): Metadata {
  const address = sitePath(locale, path);
  return {
    title: { absolute: title },
    description,
    // Each language has its own address; tell search engines about the other one.
    alternates: {
      canonical: address,
      languages: { en: path, ar: sitePath("ar", path), "x-default": path },
    },
    openGraph: {
      type: "website",
      siteName: APP_CONFIG.name,
      title,
      description,
      url: address,
      locale: locale === "ar" ? "ar_EG" : "en_GB",
      alternateLocale: locale === "ar" ? ["en_GB"] : ["ar_EG"],
    },
    twitter: { card: "summary_large_image", title, description },
    robots: { index: true, follow: true, "max-image-preview": "large" },
  };
}

type Crumb = { name: string; path: string };

/**
 * Structured data for search engines (schema.org JSON-LD): who we are, the product, and where
 * the page sits. Only plain facts the pages already state; no ratings, prices or contacts.
 */
export function StructuredData({ description, crumbs }: { description: string; crumbs: Crumb[] }) {
  const site = APP_CONFIG.siteUrl;
  const organisation = {
    "@type": "Organization",
    "@id": `${site}/#organization`,
    name: APP_CONFIG.name,
    url: `${site}/`,
    logo: `${site}/apple-icon`,
  };
  const graph = [
    organisation,
    {
      "@type": "WebSite",
      "@id": `${site}/#website`,
      name: APP_CONFIG.name,
      url: `${site}/`,
      inLanguage: ["en", "ar"],
      publisher: { "@id": organisation["@id"] },
    },
    {
      "@type": "SoftwareApplication",
      name: APP_CONFIG.name,
      applicationCategory: "BusinessApplication",
      applicationSubCategory: "Construction project management",
      operatingSystem: "Web",
      inLanguage: ["en", "ar"],
      description,
      publisher: { "@id": organisation["@id"] },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((crumb, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: crumb.name,
        item: `${site}${crumb.path}`,
      })),
    },
  ];
  const json = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
  return (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD must be raw JSON; "<" is escaped above.
      dangerouslySetInnerHTML={{ __html: json }}
      type="application/ld+json"
    />
  );
}
