import { cookies } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import type { Metadata } from "next";

import { PageFrame } from "@/components/app/page-frame";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { GUIDE_BASICS, GUIDE_SCREENS, guideById, HELP_COPY } from "@/lib/help/guides";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";

import { PrintGuideButton } from "./print-guide-button";

type Props = { params: Promise<{ guideId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [{ guideId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const guide = guideById(guideId);
  return { title: `${guide ? guide.title[locale] : HELP_COPY[locale].title} | Blueprint Authority` };
}

/**
 * One job guide (UX plan step 6, owner request 11 Dec 2026). The guide is public reading for anyone signed in: it
 * describes pages, it shows no project data. "Print or save as PDF" prints only the guide.
 */
export default async function GuidePage({ params }: Props) {
  const [{ guideId }, cookieStore] = await Promise.all([params, cookies()]);
  const locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  const copy = HELP_COPY[locale];
  const guide = guideById(guideId);
  if (!guide) notFound();
  const screen = GUIDE_SCREENS[guide.id];

  return (
    <PageFrame locale={locale}>
      {/* Printing shows the guide alone, on white, without the menu and header around it. */}
      <style>{`@media print {
        body * { visibility: hidden !important; }
        #help-guide, #help-guide * { visibility: visible !important; }
        #help-guide { position: absolute; inset: 0; padding: 0 12mm; }
        #help-guide .no-print { display: none !important; }
        #help-guide section, #help-guide figure { break-inside: avoid; }
      }`}</style>
      <article id="help-guide" className="flex flex-col gap-6" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        <PageHeader
          locale={locale}
          breadcrumb={[{ label: copy.back, href: "/dashboard/help" }, { label: guide.title[locale] }]}
          title={guide.title[locale]}
          description={guide.who[locale]}
          actions={
            <div className="no-print flex flex-wrap gap-2">
              <PrintGuideButton label={copy.print} />
              <Button asChild variant="outline">
                <Link href="/dashboard/help">{copy.back}</Link>
              </Button>
            </div>
          }
        />
        <p className="no-print text-muted-foreground text-xs">{copy.printHint}</p>

        <section aria-labelledby="guide-where" className="flex flex-col gap-2">
          <h2 id="guide-where" className="text-lg font-semibold">
            {copy.where}
          </h2>
          <ul className="flex max-w-[70ch] list-disc flex-col gap-1.5 ps-5 text-sm leading-relaxed">
            {guide.where.map((line) => (
              <li key={line.en}>{line[locale]}</li>
            ))}
          </ul>
        </section>

        {screen ? (
          <figure aria-labelledby="guide-screen" className="flex flex-col gap-2">
            <h2 id="guide-screen" className="text-lg font-semibold">
              {copy.screen}
            </h2>
            <Image
              src={`/help/${guide.id}-${locale}.jpg`}
              alt={screen[locale]}
              width={1280}
              height={800}
              // Loaded at once so the picture is there when the guide is printed.
              loading="eager"
              sizes="(min-width: 1024px) 896px, 100vw"
              className="h-auto w-full max-w-4xl rounded-lg border shadow-sm"
            />
            <figcaption className="text-muted-foreground text-sm">{screen[locale]}</figcaption>
          </figure>
        ) : null}

        <section aria-labelledby="guide-tasks" className="flex flex-col gap-4">
          <h2 id="guide-tasks" className="text-lg font-semibold">
            {copy.tasks}
          </h2>
          {guide.tasks.map((task, index) => (
            <section
              key={task.title.en}
              id={`task-${index + 1}`}
              className="bg-card scroll-mt-28 flex flex-col gap-2 rounded-xl border p-4"
            >
              <h3 className="font-semibold">
                <span className="text-muted-foreground me-2 tabular-nums">{index + 1}.</span>
                {task.title[locale]}
              </h3>
              <ol className="flex max-w-[70ch] list-decimal flex-col gap-1.5 ps-5 text-sm leading-relaxed">
                {task.steps.map((step) => (
                  <li key={step.en}>{step[locale]}</li>
                ))}
              </ol>
            </section>
          ))}
        </section>

        {guide.tips.length > 0 ? (
          <section aria-labelledby="guide-tips" className="flex flex-col gap-2">
            <h2 id="guide-tips" className="text-lg font-semibold">
              {copy.tips}
            </h2>
            <ul className="flex max-w-[70ch] list-disc flex-col gap-1.5 ps-5 text-sm leading-relaxed">
              {guide.tips.map((line) => (
                <li key={line.en}>{line[locale]}</li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="guide-basics" className="flex flex-col gap-2">
          <h2 id="guide-basics" className="text-lg font-semibold">
            {copy.basics}
          </h2>
          <ul className="flex max-w-[70ch] list-disc flex-col gap-1.5 ps-5 text-sm leading-relaxed">
            {GUIDE_BASICS.map((line) => (
              <li key={line.en}>{line[locale]}</li>
            ))}
          </ul>
        </section>
      </article>
    </PageFrame>
  );
}
