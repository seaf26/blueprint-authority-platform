"use client";

import { useState } from "react";

import Link from "next/link";

import { PageSection } from "@/components/app/page-frame";
import { type LeaveBalance, type LeavePeople, leavePeoplePage, leavePersonPage, nameOf } from "@/lib/company/leave";
import { personJob, personName } from "@/lib/company/people";
import { fill } from "@/lib/i18n/company-attendance-copy";
import { companyLeaveCopy, leaveDays } from "@/lib/i18n/company-leave-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { fieldClass } from "../../people/form-parts";
import { YearLinks } from "./year-links";

/** With more people than this, a search box is worth its place. */
const SEARCH_FROM = 12;

export function PeopleList({ data, locale }: { readonly data: LeavePeople; readonly locale: DashboardLocale }) {
  const copy = companyLeaveCopy[locale];
  const [search, setSearch] = useState("");
  const wanted = search.trim().toLowerCase();
  const shown = wanted
    ? data.people.filter((person) =>
        [person.nameAr, person.nameEn, person.jobAr, person.jobEn].some((text) => text?.toLowerCase().includes(wanted)),
      )
    : data.people;
  const words = (type: LeaveBalance) =>
    type.left === null ? copy.missing : fill(copy.left, { count: leaveDays(type.left, locale) });
  const counted = (types: readonly LeaveBalance[]) =>
    types.filter((type) => type.hasAmount && (type.isOffered || type.taken > 0 || type.waiting > 0));

  return (
    <PageSection
      title={copy.peopleTab}
      action={<YearLinks href={leavePeoplePage} locale={locale} thisYear={data.thisYear} year={data.year} />}
    >
      <div className="grid gap-4">
        <p className="text-muted-foreground text-sm">{copy.peopleIntro}</p>
        {data.people.length > SEARCH_FROM ? (
          <input
            aria-label={copy.search}
            className={fieldClass}
            placeholder={copy.search}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        ) : null}
        {shown.length === 0 ? <p className="text-sm">{wanted ? copy.noMatch : copy.noPeople}</p> : null}
        <ul className="grid gap-3 md:grid-cols-2 empty:hidden">
          {shown.map((person) => (
            <li key={person.id}>
              <Link
                className="hover:bg-muted/40 grid h-full content-start gap-2 rounded-lg border p-3 text-sm"
                href={leavePersonPage(person.id, data.year)}
                prefetch={false}
              >
                <span className="min-w-0">
                  <bdi className="font-semibold break-words">{personName(person, locale)}</bdi>
                  <span className="text-muted-foreground block text-xs">
                    <bdi>{personJob(person, locale)}</bdi>
                  </span>
                </span>
                {counted(person.types).map((type) => (
                  <span key={type.typeId} className="flex flex-wrap justify-between gap-x-3">
                    <bdi>{nameOf(type, locale)}</bdi>
                    <span className={type.left === null ? "text-warning" : "tabular-nums"}>{words(type)}</span>
                  </span>
                ))}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </PageSection>
  );
}
