"use client";

import { useState } from "react";

import Link from "next/link";

import { PageSection } from "@/components/app/page-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import { type AttendanceOverview, clockText } from "@/lib/company/attendance";
import { sendPeople } from "@/lib/company/people";
import { attendanceError, companyAttendanceCopy, fill } from "@/lib/i18n/company-attendance-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import { type Message, MessageLine, tapClass } from "../people/form-parts";
import { MarkBadge, MarkTimes } from "./mark-parts";

/** A person's own day. Office people press here; site people see what the site marked. */
export function MyDay({
  me,
  locale,
  onPressed,
}: {
  readonly me: NonNullable<AttendanceOverview["me"]>;
  readonly locale: DashboardLocale;
  readonly onPressed: (next: AttendanceOverview) => void;
}) {
  const copy = companyAttendanceCopy[locale];
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const { mark } = me;
  const next = !me.canPress ? null : !mark ? "in" : mark.status === "present" && !mark.leftAt ? "out" : null;

  async function press(action: "in" | "out") {
    setPending(true);
    setMessage(null);
    const result = await sendPeople<AttendanceOverview>("/api/company/attendance/press", "POST", { action });
    setPending(false);
    if (!result.ok) return setMessage({ kind: "error", text: attendanceError(copy, result.status, result.code) });
    onPressed(result.data);
    setMessage({ kind: "ok", text: action === "in" ? copy.pressedIn : copy.pressedOut });
  }

  return (
    <PageSection
      title={copy.myDay}
      action={
        <Link
          className={buttonVariants({ variant: "outline", className: tapClass })}
          href={`/dashboard/company/attendance/${me.personId}`}
          prefetch={false}
        >
          {copy.myMonth}
        </Link>
      }
    >
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {mark ? (
            <>
              <MarkBadge locale={locale} status={mark.status} />
              {mark.cameAt && !mark.leftAt ? (
                <span className="text-sm tabular-nums">
                  {fill(copy.inSince, { time: clockText(mark.cameAt, locale) })}
                </span>
              ) : (
                <MarkTimes locale={locale} mark={mark} />
              )}
            </>
          ) : (
            <p className="text-sm">{me.onLeave ? copy.meOnLeave : me.canPress ? copy.notInYet : copy.siteHint}</p>
          )}
        </div>
        {next ? (
          <div className="grid gap-2">
            <Button
              type="button"
              className="min-h-12 w-full text-base sm:w-56"
              disabled={pending}
              onClick={() => press(next)}
            >
              {pending ? copy.saving : next === "in" ? copy.pressIn : copy.pressOut}
            </Button>
            <p className="text-muted-foreground text-xs">{copy.pressHint}</p>
          </div>
        ) : null}
        <MessageLine message={message} />
      </div>
    </PageSection>
  );
}
