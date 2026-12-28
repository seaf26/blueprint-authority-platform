import { cookies } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  ArrowRight,
  Banknote,
  BookOpen,
  FileSignature,
  FolderTree,
  Gavel,
  HardHat,
  Languages,
  LibraryBig,
  ListChecks,
  PencilRuler,
  Rocket,
  Search,
} from "lucide-react";
import type { Metadata } from "next";

import { DOC_COLOURS } from "@/components/docs/docs-view";
import { Button } from "@/components/ui/button";
import { DOC_COPY, DOC_GROUPS } from "@/lib/docs";
import { GUIDE_BASICS, GUIDE_SCREENS, GUIDES, type Guide, guidesFor, HELP_COPY } from "@/lib/help/guides";
import { type DashboardLocale, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { currentAccessGrants, currentCustomer, SESSION_COOKIE } from "@/server/auth/bff";

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  return { title: `${HELP_COPY[locale].title} | Blueprint Authority` };
}

/** The company types as three columns of about the same length. */
const GUIDE_COLUMNS: ReadonlyArray<ReadonlyArray<Guide["company"]>> = [
  ["Owner"],
  ["Consultant", "Any", "Platform"],
  ["Contractor"],
];

/** In the order of DOC_GROUPS and GUIDE_BASICS. */
const CHAPTER_ICONS = [Rocket, PencilRuler, Gavel, FileSignature, HardHat, Banknote, LibraryBig];
const BASIC_ICONS = [ListChecks, FolderTree, Search, Languages];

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

  const yours = new Set(mine.map((guide) => guide.id));

  return (
    <div
      className={`@container mx-auto flex w-full max-w-[100rem] flex-col gap-10 ${DOC_COLOURS.system}`}
      data-docs-page=""
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
    >
      <header className="bg-(--docs-link)/10 border-(--docs-link)/25 grid gap-8 rounded-xl border p-6 @4xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] @4xl:items-center @4xl:p-8">
        <div className="flex flex-col items-start gap-3">
          <h1 className="text-3xl font-semibold text-balance @4xl:text-4xl">{copy.title}</h1>
          <p className="text-muted-foreground max-w-[55ch] leading-7">{copy.description}</p>
          <Button asChild className="mt-2 min-h-11 px-5">
            <Link href="/dashboard/help/docs">
              <BookOpen aria-hidden="true" className="size-4" />
              {DOC_COPY[locale].openDocs}
            </Link>
          </Button>
        </div>
        <nav aria-label={DOC_COPY[locale].menu} className="grid grid-cols-2 gap-2 @2xl:grid-cols-3 @6xl:grid-cols-4">
          {DOC_GROUPS.map((group, index) => {
            const Icon = CHAPTER_ICONS[index] ?? BookOpen;
            return (
              <Link
                className="bg-card hover:border-(--docs-link) flex min-h-12 items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors"
                href={`/dashboard/help/docs/${group.slugs[0]}`}
                key={group.slugs[0]}
                prefetch={false}
              >
                <Icon aria-hidden="true" className="text-(--docs-link) size-4 shrink-0" />
                {group.name[locale]}
              </Link>
            );
          })}
        </nav>
      </header>

      <section aria-labelledby="help-yours" className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold" id="help-yours">
          {copy.yours}
        </h2>
        {mine.length > 0 ? (
          <div className={`grid gap-4 ${mine.length > 1 ? "@4xl:grid-cols-2" : ""}`}>
            {mine.map((guide) => (
              <YourGuide alone={mine.length === 1} guide={guide} key={guide.id} locale={locale} />
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">{copy.yoursNone}</p>
        )}
      </section>

      <section aria-labelledby="help-basics" className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold" id="help-basics">
          {copy.basics}
        </h2>
        <ul className="grid gap-4 @2xl:grid-cols-2 @6xl:grid-cols-4">
          {GUIDE_BASICS.map((line, index) => {
            const Icon = BASIC_ICONS[index] ?? BookOpen;
            return (
              <li className="bg-card flex flex-col gap-3 rounded-xl border p-5 text-sm leading-6" key={line.en}>
                <span className="bg-(--docs-link)/15 text-(--docs-link) flex size-9 items-center justify-center rounded-lg">
                  <Icon aria-hidden="true" className="size-4.5" />
                </span>
                {line[locale]}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="help-all" className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold" id="help-all">
          {copy.all}
        </h2>
        <div className="grid items-start gap-6 @3xl:grid-cols-2 @6xl:grid-cols-3">
          {GUIDE_COLUMNS.map((companies) => (
            <div className="flex flex-col gap-6" key={companies[0]}>
              {companies.map((company) => (
                <div className="flex flex-col gap-2" key={company}>
                  <h3 className="text-muted-foreground text-sm font-semibold">{copy.companies[company]}</h3>
                  <ul className="bg-card divide-y overflow-hidden rounded-xl border">
                    {GUIDES.filter((guide) => guide.company === company).map((guide) => (
                      <li key={guide.id}>
                        <Link
                          className="group hover:bg-(--docs-link)/10 flex items-center gap-3 px-4 py-3.5 transition-colors"
                          href={`/dashboard/help/${guide.id}`}
                          prefetch={false}
                        >
                          <span className="flex min-w-0 flex-1 flex-col gap-1">
                            <span className="flex flex-wrap items-center gap-2 font-medium">
                              {guide.title[locale]}
                              {yours.has(guide.id) ? (
                                <span className="bg-(--docs-link)/15 text-(--docs-link) rounded-full px-2 py-0.5 text-xs">
                                  {copy.yours}
                                </span>
                              ) : null}
                            </span>
                            <span className="text-muted-foreground text-sm leading-6">{guide.who[locale]}</span>
                          </span>
                          <ArrowRight
                            aria-hidden="true"
                            className="text-(--docs-link) size-4 shrink-0 transition-transform group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1"
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/** The reader's own guide: its tasks, each one a link to its steps, beside a picture of the main screen. */
function YourGuide({ guide, locale, alone }: { guide: Guide; locale: DashboardLocale; alone: boolean }) {
  const screen = GUIDE_SCREENS[guide.id];
  const href = `/dashboard/help/${guide.id}`;
  return (
    <div
      className={`bg-card border-(--docs-link)/50 grid gap-6 rounded-xl border p-5 @4xl:p-6 ${alone ? "@4xl:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] @4xl:items-center" : ""}`}
    >
      <div className="flex flex-col items-start gap-4">
        <div className="flex flex-col gap-1.5">
          <h3 className="text-2xl font-semibold">{guide.title[locale]}</h3>
          <p className="text-muted-foreground max-w-[65ch] leading-7">{guide.who[locale]}</p>
        </div>
        <ul className={`grid w-full gap-2 ${alone ? "@6xl:grid-cols-2" : ""}`}>
          {guide.tasks.map((task, index) => (
            <li key={task.title.en}>
              <Link
                className="hover:border-(--docs-link) hover:bg-(--docs-link)/10 flex h-full min-h-11 items-center gap-3 rounded-lg border px-3 py-2 text-sm font-medium transition-colors"
                href={`${href}#task-${index + 1}`}
                prefetch={false}
              >
                <span
                  aria-hidden="true"
                  className="bg-(--docs-link)/15 text-(--docs-link) flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                >
                  {index + 1}
                </span>
                {task.title[locale]}
              </Link>
            </li>
          ))}
        </ul>
        <Button asChild className="min-h-11 px-5">
          <Link href={href}>
            {HELP_COPY[locale].open}
            <ArrowRight aria-hidden="true" className="size-4 rtl:rotate-180" />
          </Link>
        </Button>
      </div>
      {screen && alone ? (
        <Image
          alt={screen[locale]}
          className="h-auto w-full rounded-lg border"
          height={800}
          sizes="(min-width: 1024px) 544px, 100vw"
          src={`/help/${guide.id}-${locale}.jpg`}
          width={1280}
        />
      ) : null}
    </div>
  );
}
