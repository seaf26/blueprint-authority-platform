import { StatusBadge, type StatusKey } from "@/components/app/status-badge";
import { clockText, type Mark } from "@/lib/company/attendance";
import { leavesNextDay, type MarkDraft, type MarkStatus } from "@/lib/company/attendance-marks.mjs";
import { momentText } from "@/lib/company/people";
import { companyAttendanceCopy, fill } from "@/lib/i18n/company-attendance-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

export const MARK_STATUSES = ["present", "absent", "leave"] as const;
const BADGE: Record<MarkStatus, StatusKey> = { present: "approved", absent: "rejected", leave: "in-review" };

export function MarkBadge({
  status,
  locale,
}: {
  readonly status: MarkStatus | null;
  readonly locale: DashboardLocale;
}) {
  const copy = companyAttendanceCopy[locale];
  return (
    <StatusBadge status={status ? BADGE[status] : "pending"}>{status ? copy[status] : copy.notMarked}</StatusBadge>
  );
}

/** "07:55 to 16:30", with a word when the person left after midnight. */
export function MarkTimes({ mark, locale }: { readonly mark: MarkDraft; readonly locale: DashboardLocale }) {
  const copy = companyAttendanceCopy[locale];
  if (mark.status !== "present" || !mark.cameAt) return null;
  if (!mark.leftAt) {
    return (
      <span className="text-sm tabular-nums">{fill(copy.noLeaving, { time: clockText(mark.cameAt, locale) })}</span>
    );
  }
  return (
    <span className="text-sm tabular-nums">
      {fill(copy.workedFrom, { from: clockText(mark.cameAt, locale), to: clockText(mark.leftAt, locale) })}
      {leavesNextDay(mark) ? ` (${copy.nextDayNote})` : null}
    </span>
  );
}

/** Where a mark came from, and what it said before HR corrected it. */
export function MarkStory({ mark, locale }: { readonly mark: Mark; readonly locale: DashboardLocale }) {
  const copy = companyAttendanceCopy[locale];
  return (
    <div className="text-muted-foreground grid gap-1 text-xs">
      <p>
        <bdi>{fill(copy.sources[mark.source], { who: mark.by ?? copy.someone })}</bdi>
      </p>
      {/* Only worth a line when the signal really held it back. */}
      {mark.savedOnPhoneAt && mark.savedOnPhoneAt.slice(0, 16) !== mark.receivedAt.slice(0, 16) ? (
        <p>
          {fill(copy.phoneTimes, {
            saved: momentText(mark.savedOnPhoneAt, locale),
            received: momentText(mark.receivedAt, locale),
          })}
        </p>
      ) : null}
      {mark.status === "absent" ? (
        <p>
          <bdi>
            {mark.reason
              ? fill(copy.why, { reason: mark.reason })
              : mark.reasonGiven
                ? copy.reasonGiven
                : copy.reasonMissing}
          </bdi>
        </p>
      ) : null}
      {mark.earlier.map((old) => (
        <div key={`${old.at}-${old.status}-${old.cameAt}-${old.leftAt}`} className="border-s-2 ps-2">
          <p>
            <bdi>{fill(copy.before, { who: old.by ?? copy.someone, when: momentText(old.at, locale) })}</bdi>
          </p>
          <p>
            {old.status ? copy[old.status] : copy.notMarked}
            {old.status === "present" ? (
              <>
                {": "}
                <MarkTimes locale={locale} mark={{ status: old.status, cameAt: old.cameAt, leftAt: old.leftAt }} />
              </>
            ) : null}
          </p>
          {old.reason ? (
            <p>
              <bdi>{fill(copy.why, { reason: old.reason })}</bdi>
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}
