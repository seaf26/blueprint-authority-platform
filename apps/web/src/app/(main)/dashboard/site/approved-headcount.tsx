"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { countText } from "@/lib/company/people";
import { type Headcount, reportFill } from "@/lib/company/worker-sheet.mjs";
import { workersDayPage, workersDayUrl } from "@/lib/company/workers";
import { fill } from "@/lib/i18n/company-attendance-copy";
import { companyWorkersCopy } from "@/lib/i18n/company-workers-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Current = Parameters<typeof reportFill>[1];
type Fill = NonNullable<ReturnType<typeof reportFill>>;

/**
 * Spec 373: puts the approved headcount of the day in the daily report. Only empty boxes are filled, or the ones this
 * filled itself for another date; anything a person typed stays until they press the button. Shows nothing without
 * signal, and to people who may not read the count.
 */
export function ApprovedHeadcount({
  projectId,
  reportDate,
  current,
  locale,
  onFill,
}: {
  readonly projectId: string;
  readonly reportDate: string;
  readonly current: Current;
  readonly locale: DashboardLocale;
  readonly onFill: (fill: Fill) => void;
}) {
  const copy = companyWorkersCopy[locale];
  const [headcount, setHeadcount] = useState<Headcount | null>(null);
  const latest = useRef({ current, onFill });
  latest.current = { current, onFill };
  const own = useRef<Fill>({});

  useEffect(() => {
    setHeadcount(null);
    if (!UUID.test(projectId) || !DAY.test(reportDate)) return;
    let active = true;
    void fetch(`${workersDayUrl(projectId, reportDate)}/headcount`, { cache: "no-store", credentials: "same-origin" })
      .then(async (response) => (response.ok ? ((await response.json()) as { data: Headcount }).data : null))
      .catch(() => null)
      .then((next) => {
        if (!active || next === null) return;
        setHeadcount(next);
        const { current: typed, onFill: put } = latest.current;
        // What this filled for the date shown before belongs to that date, so it counts as empty.
        const labourIsOwn = own.current.labourCount !== undefined && own.current.labourCount === typed.labourCount;
        const workersAreOwn =
          own.current.workers !== undefined && JSON.stringify(own.current.workers) === JSON.stringify(typed.workers);
        const cleared: Current = {
          labourCount: labourIsOwn ? "" : typed.labourCount,
          workers: workersAreOwn ? [] : typed.workers,
        };
        const found = reportFill(next, cleared) ?? {};
        own.current = found;
        const fills: Fill = {
          ...(labourIsOwn ? { labourCount: "" } : {}),
          ...(workersAreOwn ? { workers: [] } : {}),
          ...found,
        };
        if (Object.keys(fills).length > 0) put(fills);
      });
    return () => {
      active = false;
    };
  }, [projectId, reportDate]);

  if (!headcount || headcount.state === "none") return null;
  const waiting = headcount.state === "waiting";
  const differs = reportFill(headcount, current, true);
  const text = waiting
    ? copy.reportWaiting
    : fill(differs ? copy.reportDiffers : copy.reportApproved, { count: countText(headcount.total ?? 0, locale) });
  return (
    <div
      className="bg-muted/40 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg p-3 text-sm"
      data-testid="site-dr-headcount"
      role="status"
    >
      <span className="min-w-0 flex-1 basis-60">{text}</span>
      {differs ? (
        <Button
          type="button"
          className="min-h-11 px-3 md:min-h-9"
          variant="outline"
          onClick={() => {
            own.current = { ...own.current, ...differs };
            onFill(differs);
          }}
        >
          {copy.reportUse}
        </Button>
      ) : null}
      <Link
        className="inline-flex min-h-11 items-center font-medium underline underline-offset-4 md:min-h-9"
        href={workersDayPage(projectId, reportDate)}
        prefetch={false}
      >
        {copy.reportOpen}
      </Link>
    </div>
  );
}
