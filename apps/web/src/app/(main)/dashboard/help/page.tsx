import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DOC_COPY } from "@/lib/docs";
import { GUIDE_BASICS, GUIDES, type Guide, guidesFor, HELP_COPY } from "@/lib/help/guides";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { currentAccessGrants, currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${HELP_COPY[locale].title} | Blueprint Authority` };
}

const COMPANY_ORDER: readonly Guide["company"][] = ["Any", "Owner", "Consultant", "Contractor", "Platform"];

/** UX plan step 6 (owner request 11 Dec 2026): a guide for each job, the person's own first. */
export default async function HelpPage() {
  const cookieStore = await cookies();
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = HELP_COPY[locale];
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");

  const [customer, access] = await Promise.all([currentCustomer(handle), currentAccessGrants(handle)]);
  if (customer.status === "unauthenticated") redirect("/auth/v2/login");
  const companyTypes = customer.status === "ready" ? customer.customer.companyTypes : [];
  const roleIds = access.status === "ready" ? access.grants.map((grant) => grant.roleId) : [];
  const mine = guidesFor(roleIds, companyTypes);

  return (
    <PageFrame locale={locale}>
      <PageHeader locale={locale} title={copy.title} description={copy.description} />

      <Card className="border-2 border-blue-600 bg-blue-600/10">
        <CardHeader className="gap-2">
          <CardTitle className="text-base">{DOC_COPY[locale].title}</CardTitle>
          <CardDescription>{DOC_COPY[locale].description}</CardDescription>
          <div>
            <Button asChild className="min-h-11 bg-blue-600 px-5 text-white hover:bg-blue-500">
              <Link href="/dashboard/help/docs">
                {DOC_COPY[locale].openDocs}
                <ArrowRight aria-hidden="true" className="size-4 rtl:rotate-180" />
              </Link>
            </Button>
          </div>
        </CardHeader>
      </Card>

      <section aria-labelledby="help-yours" className="flex flex-col gap-3">
        <h2 id="help-yours" className="text-lg font-semibold">
          {copy.yours}
        </h2>
        {mine.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2">
            {mine.map((guide) => (
              <GuideCard key={guide.id} guide={guide} locale={locale} highlight />
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">{copy.yoursNone}</p>
        )}
      </section>

      <section aria-labelledby="help-basics" className="flex flex-col gap-3">
        <h2 id="help-basics" className="text-lg font-semibold">
          {copy.basics}
        </h2>
        <ul className="flex max-w-[70ch] list-disc flex-col gap-2 ps-5 text-sm leading-relaxed">
          {GUIDE_BASICS.map((line) => (
            <li key={line.en}>{line[locale]}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="help-all" className="flex flex-col gap-4">
        <h2 id="help-all" className="text-lg font-semibold">
          {copy.all}
        </h2>
        {COMPANY_ORDER.map((company) => {
          const guides = GUIDES.filter((guide) => guide.company === company);
          if (guides.length === 0) return null;
          return (
            <div key={company} className="flex flex-col gap-2">
              <h3 className="text-muted-foreground text-sm font-medium">{copy.companies[company]}</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {guides.map((guide) => (
                  <GuideCard key={guide.id} guide={guide} locale={locale} />
                ))}
              </div>
            </div>
          );
        })}
      </section>
    </PageFrame>
  );
}

function GuideCard({ guide, locale, highlight = false }: { guide: Guide; locale: "en" | "ar"; highlight?: boolean }) {
  return (
    <Card className={highlight ? "border-foreground" : undefined}>
      <CardHeader className="gap-2">
        <CardTitle className="text-base">
          <Link className="hover:underline" href={`/dashboard/help/${guide.id}`}>
            {guide.title[locale]}
          </Link>
        </CardTitle>
        <CardDescription>{guide.who[locale]}</CardDescription>
        <div>
          <Button asChild size="sm" variant={highlight ? "default" : "outline"}>
            <Link href={`/dashboard/help/${guide.id}`}>{HELP_COPY[locale].open}</Link>
          </Button>
        </div>
      </CardHeader>
    </Card>
  );
}
