import Link from "next/link";

import { ArrowDown, ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { landingCopy } from "@/lib/i18n/landing-copy";

import styles from "../landing.module.css";
import { formatStageNumber } from "./stage-number";

type LandingCopy = (typeof landingCopy)["en"];

export function Hero({
  copy,
  stages,
  locale,
}: {
  copy: LandingCopy["hero"];
  stages: LandingCopy["stages"];
  locale: DashboardLocale;
}) {
  return (
    <section aria-labelledby="hero-title" className="border-b">
      <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-center lg:gap-16 lg:py-24">
        <div className="flex flex-col gap-6">
          <p className="font-medium text-muted-foreground text-sm">{copy.eyebrow}</p>
          <h1
            className="text-balance font-semibold text-3xl leading-tight tracking-tight sm:text-4xl lg:text-5xl"
            id="hero-title"
          >
            {copy.title}
          </h1>
          <p className="max-w-xl text-pretty text-base text-muted-foreground leading-7 sm:text-lg sm:leading-8">
            {copy.body}
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Button asChild className="h-10 px-4" size="lg">
              <Link href="/auth/v2/login" prefetch={false}>
                {copy.primary}
                <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" data-icon="inline-end" />
              </Link>
            </Button>
            <Button asChild className="h-10 px-4" size="lg" variant="outline">
              <a href="#stages">
                {copy.secondary}
                <ArrowDown aria-hidden="true" data-icon="inline-end" />
              </a>
            </Button>
          </div>
          <p className="text-muted-foreground text-sm">{copy.invitationNote}</p>
        </div>

        {/* Decorative overview of the six stages; the same content is listed as text in the Stages section. */}
        <div aria-hidden="true" className={`${styles.blueprint} rounded-2xl border p-5 sm:p-8`}>
          <ol className="relative flex flex-col gap-3">
            {stages.items.map((stage, index) => (
              <li
                className="relative flex items-center gap-4 rounded-xl border bg-background/90 px-4 py-3 shadow-xs"
                key={stage.name}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full border font-medium text-xs tabular-nums">
                  {formatStageNumber(index + 1, locale)}
                </span>
                <span className="font-medium text-sm">{stage.name}</span>
                <span className="ms-auto h-1.5 w-16 overflow-hidden rounded-full bg-muted sm:w-24">
                  <span
                    className="block h-full rounded-full bg-foreground/70"
                    style={{ width: `${Math.round(((index + 1) / stages.items.length) * 100)}%` }}
                  />
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
