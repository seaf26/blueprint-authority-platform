"use client";

import { programmeCopy } from "./programme-copy";

type Locale = "en" | "ar";
type GanttActivity = { activity_id: string; discipline: string; planned_start: string; planned_end: string; duration_days: number | null; milestone_ref: string | null; critical_path: boolean };

const DAY = 86_400_000;
const MONTH_WIDTH = 72;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function dayOf(value: string): number | null {
  if (!DATE.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isNaN(time) ? null : Math.round(time / DAY);
}

/**
 * Owner request 19 Dec 2026: show the programme like P6 does, a Gantt chart. Built from the activities read from
 * the file: grouped by discipline, a bar per activity, critical path red, milestones as diamonds, plus today and
 * the contract completion date. The time axis always runs left to right, as P6 draws it, in Arabic too.
 */
export function ProgrammeGantt({ activities, locale, completionDate }: { activities: GanttActivity[]; locale: Locale; completionDate?: string | null }) {
  const copy = programmeCopy[locale];
  const rows = activities
    .map((activity) => ({ activity, start: dayOf(activity.planned_start), end: dayOf(activity.planned_end) }))
    .filter((row): row is { activity: GanttActivity; start: number; end: number } => row.start !== null && row.end !== null);
  if (rows.length === 0) return null;

  const completion = completionDate ? dayOf(completionDate) : null;
  const today = Math.floor(Date.now() / DAY);
  const first = Math.min(...rows.map((row) => row.start));
  const last = Math.max(...rows.map((row) => row.end), completion ?? -Infinity);
  const firstDate = new Date(first * DAY);
  const lastDate = new Date(last * DAY);
  const months: Array<{ start: number; end: number; date: Date }> = [];
  for (let year = firstDate.getUTCFullYear(), month = firstDate.getUTCMonth(); year < lastDate.getUTCFullYear() || (year === lastDate.getUTCFullYear() && month <= lastDate.getUTCMonth()); month === 11 ? (year++, month = 0) : month++) {
    const start = Date.UTC(year, month, 1) / DAY;
    months.push({ start, end: Date.UTC(year, month + 1, 1) / DAY, date: new Date(start * DAY) });
  }
  const axisStart = months[0].start;
  const axisDays = months[months.length - 1].end - axisStart;
  const width = months.length * MONTH_WIDTH;
  const at = (day: number) => `${((day - axisStart) / axisDays) * 100}%`;
  const span = (from: number, to: number) => `${Math.max(((to - from + 1) / axisDays) * 100, 0.4)}%`;
  const monthLabel = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { month: "short", timeZone: "UTC" });
  const yearLabel = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { year: "numeric", timeZone: "UTC" });

  const groups = new Map<string, typeof rows>();
  for (const row of [...rows].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const list = groups.get(row.activity.discipline) ?? [];
    list.push(row);
    groups.set(row.activity.discipline, list);
  }

  type Marker = { day: number; label: string; className: string };
  const markers = ([
    today >= axisStart && today <= axisStart + axisDays ? { day: today, label: copy.ganttToday, className: "border-sky-600" } : null,
    completion !== null ? { day: completion, label: copy.ganttCompletion, className: "border-foreground border-dashed" } : null,
  ] as Array<Marker | null>).filter((marker): marker is Marker => marker !== null);

  return (
    <div className="grid gap-2">
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-5 rounded-sm bg-red-600" />{copy.ganttCritical}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-5 rounded-sm bg-emerald-600" />{copy.ganttOther}</span>
        <span className="flex items-center gap-1.5"><span className="inline-block size-2.5 rotate-45 bg-foreground" />{copy.milestone}</span>
        {markers.map((marker) => <span key={marker.label} className="flex items-center gap-1.5"><span className={`inline-block h-3 border-s-2 ${marker.className}`} />{marker.label}</span>)}
      </div>
      <div dir="ltr" className="max-h-[32rem] overflow-auto rounded-md border text-xs">
        <div className="grid" style={{ gridTemplateColumns: `minmax(11rem, 16rem) ${width}px` }}>
          <div className="bg-muted sticky top-0 left-0 z-30 border-e border-b px-2 py-1.5 font-medium" dir={locale === "ar" ? "rtl" : "ltr"}>{copy.activityId}</div>
          <div className="bg-muted sticky top-0 z-20 border-b">
            <div className="relative h-5 border-b">{months.filter((month, index) => index === 0 || month.date.getUTCMonth() === 0).map((month) => <span key={month.start} className="absolute top-0.5 ps-1 font-medium" style={{ left: at(month.start) }}>{yearLabel.format(month.date)}</span>)}</div>
            <div className="relative h-5">{months.map((month) => <span key={month.start} className="text-muted-foreground absolute top-0 h-full truncate border-s ps-1 leading-5" style={{ left: at(month.start), width: `${MONTH_WIDTH}px` }}>{monthLabel.format(month.date)}</span>)}</div>
          </div>
          {[...groups.entries()].map(([discipline, list]) => {
            const groupStart = Math.min(...list.map((row) => row.start));
            const groupEnd = Math.max(...list.map((row) => row.end));
            return [
              <div key={`${discipline}-label`} className="bg-muted/60 sticky left-0 z-10 border-e border-b px-2 py-1 font-medium" dir="auto">{discipline}</div>,
              <div key={`${discipline}-bar`} className="bg-muted/60 relative border-b">
                <span className="bg-foreground/70 absolute top-1/2 h-1.5 -translate-y-1/2 rounded-sm" style={{ left: at(groupStart), width: span(groupStart, groupEnd) }} />
              </div>,
              ...list.flatMap(({ activity, start, end }, index) => {
                const milestone = Boolean(activity.milestone_ref) && start === end;
                const label = activity.milestone_ref ? `${activity.activity_id} · ${activity.milestone_ref}` : activity.activity_id;
                const title = `${label} · ${activity.planned_start} → ${activity.planned_end}`;
                return [
                  <div key={`${discipline}-${index}-label`} className="bg-background sticky left-0 z-10 truncate border-e border-b px-2 py-1" title={title} dir="auto">{label}</div>,
                  <div key={`${discipline}-${index}-bar`} className="relative border-b" title={title}>
                    {months.map((month) => <span key={month.start} className="border-border/50 absolute inset-y-0 border-s" style={{ left: at(month.start) }} />)}
                    {markers.map((marker) => <span key={marker.label} className={`absolute inset-y-0 z-[1] border-s-2 ${marker.className}`} style={{ left: at(marker.day) }} />)}
                    {milestone
                      ? <span className="bg-foreground absolute top-1/2 z-[2] size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45" style={{ left: at(start) }} />
                      : <span className={`absolute top-1/2 z-[2] h-2.5 -translate-y-1/2 rounded-sm ${activity.critical_path ? "bg-red-600" : "bg-emerald-600"}`} style={{ left: at(start), width: span(start, end) }} />}
                  </div>,
                ];
              }),
            ];
          })}
        </div>
      </div>
    </div>
  );
}
