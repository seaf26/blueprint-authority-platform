"use client";

import type { ReactNode } from "react";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { companyWorkersCopy } from "@/lib/i18n/company-workers-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";

import { FormField, fieldClass, tapClass } from "../people/form-parts";

/** The site, and one step back or forward in time. The same row on the day and the week. */
export function PlaceAndDay({
  locale,
  places,
  place,
  withAll,
  names,
  back,
  forward,
  now,
  onPlace,
  children,
}: {
  readonly locale: DashboardLocale;
  readonly places: readonly { id: string; label: string }[];
  readonly place: string;
  readonly withAll?: boolean;
  readonly names: { back: string; forward: string; now: string };
  readonly back: (() => void) | null;
  readonly forward: (() => void) | null;
  readonly now: (() => void) | null;
  readonly onPlace: (id: string) => void;
  readonly children: ReactNode;
}) {
  const copy = companyWorkersCopy[locale];
  const Before = locale === "ar" ? ChevronRight : ChevronLeft;
  const After = locale === "ar" ? ChevronLeft : ChevronRight;
  return (
    <div className="flex flex-wrap items-end gap-3">
      {places.length > 1 ? (
        <div className="w-full sm:w-72">
          <FormField label={copy.site}>
            <select className={fieldClass} value={place} onChange={(event) => onPlace(event.target.value)}>
              {withAll ? <option value="all">{copy.allSites}</option> : null}
              {places.map(({ id, label }) => (
                <option key={id} value={id}>
                  {oneLanguage(label, locale)}
                </option>
              ))}
            </select>
          </FormField>
        </div>
      ) : (
        <p className="self-center text-base font-semibold">
          <bdi>{oneLanguage(places[0]?.label ?? "", locale)}</bdi>
        </p>
      )}
      <div className="flex flex-wrap items-end gap-2">
        <Button
          type="button"
          aria-label={names.back}
          className="size-11 md:size-10"
          disabled={!back}
          size="icon"
          variant="outline"
          onClick={() => back?.()}
        >
          <Before aria-hidden="true" />
        </Button>
        {children}
        <Button
          type="button"
          aria-label={names.forward}
          className="size-11 md:size-10"
          disabled={!forward}
          size="icon"
          variant="outline"
          onClick={() => forward?.()}
        >
          <After aria-hidden="true" />
        </Button>
        {now ? (
          <Button type="button" className={tapClass} variant="outline" onClick={now}>
            {names.now}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
