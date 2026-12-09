"use client";

import { useEffect, useState } from "react";

import Link from "next/link";

import { createPortal } from "react-dom";

import {
  type ContractLetterhead,
  FormLetterheadFooter,
  letterheadName,
  PartyMark,
} from "@/components/print/letterhead";
import { SignatureImage } from "@/components/site-forms/signature-image";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { type DailyReportSheet, dailyReportSheetCopy, WEATHER_CONDITIONS } from "@/lib/site/daily-report-sheet";
import { projectDay } from "@/lib/site/forms/site-forms";

export type PrintableReport = {
  report: {
    reportDate: string;
    state: string;
    correctsReportId: string | null;
    content: {
      weather?: string;
      labourCount?: number | null;
      equipment?: string[];
      completedActivities?: string[];
      ongoingActivities?: string[];
      issues?: string[];
      delays?: string[];
    };
  };
  sheet: DailyReportSheet | null;
  reportNumber: number | null;
  /** Who issued the report (null while a draft); their saved signature prints on the site engineer's line. */
  issuedBy: { name: string; company: string; signature: string | null; submittedAt: string | null } | null;
};

/** Paper order of the week on Egyptian forms: Saturday first. Indexes into the Sunday-first day names. */
const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];
const MIN_ROWS = 4;

const list = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim() !== "") : [];

function pad<T>(rows: T[], blank: T): T[] {
  return rows.length >= MIN_ROWS ? rows : [...rows, ...Array.from({ length: MIN_ROWS - rows.length }, () => blank)];
}

function DailyReportSheetPaper({
  locale,
  data,
  letterhead,
  timeZone,
}: {
  locale: DashboardLocale;
  data: PrintableReport;
  letterhead: ContractLetterhead | null;
  timeZone: string;
}) {
  const copy = dailyReportSheetCopy[locale];
  const number = (value: number | null | undefined) =>
    value === null || value === undefined
      ? ""
      : new Intl.NumberFormat(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB").format(value);
  const { report, sheet } = data;
  const content = report.content;
  const day = new Date(`${report.reportDate}T12:00:00Z`).getUTCDay();
  const consultant = letterhead?.consultants[0] ?? null;

  const activities = sheet?.activities.length
    ? sheet.activities
    : list(content.ongoingActivities).map((activity) => ({ activity, location: null, hours: null }));
  const equipment = sheet?.equipment.length
    ? sheet.equipment
    : list(content.equipment).map((name) => ({ name, count: null, location: null, notes: null }));
  const staff = sheet?.staff ?? [];
  const workers = sheet?.workers ?? [];
  const peopleRows = Math.max(staff.length, workers.length, MIN_ROWS);
  const staffTotal = staff.reduce((sum, row) => sum + (row.count ?? 0), 0);
  const workerTotal = workers.length
    ? workers.reduce((sum, row) => sum + (row.count ?? 0), 0)
    : (content.labourCount ?? null);
  const issues = [...list(content.issues), ...list(content.delays)];
  const t = copy.tables;

  return (
    <article className="form-sheet" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      {/* The paper keeps the consultant's mark on the left and the owner's on the right in both languages. */}
      <header className="form-letterhead" dir="ltr">
        <PartyMark party={consultant ?? letterhead?.contractor} locale={locale} align="start" />
        <PartyMark party={letterhead?.owner} locale={locale} align="end" />
      </header>
      <h1>{copy.printTitle}</h1>
      {report.state !== "issued" ? <p className="form-subtitle">{copy.draftMark}</p> : null}
      {report.correctsReportId ? <p className="form-subtitle">{copy.correctionMark}</p> : null}

      <div className="form-fields">
        <div className="form-field">
          <span>{copy.owner} :</span>
          <span>{letterheadName(letterhead?.owner, locale)}</span>
        </div>
        <div className="form-field">
          <span>{copy.project} :</span>
          <span>{letterhead?.project.label ?? ""}</span>
        </div>
        <div className="form-field">
          <span>{copy.consultant} :</span>
          <span>{letterhead?.consultants.map((party) => letterheadName(party, locale)).join("، ") ?? ""}</span>
        </div>
        <div className="form-field">
          <span>{copy.contractor} :</span>
          <span>{letterheadName(letterhead?.contractor, locale)}</span>
        </div>
      </div>

      <table>
        <tbody>
          <tr>
            <th>{copy.reportNumber}</th>
            <td>{number(data.reportNumber)}</td>
            <th>{copy.date}</th>
            <td dir="ltr" style={{ textAlign: locale === "ar" ? "right" : "left" }}>
              {report.reportDate}
            </td>
          </tr>
          <tr>
            <th>{copy.day}</th>
            <td colSpan={3}>
              <span className="form-choices">
                {WEEK_ORDER.map((index) => (
                  <span key={index} className="form-choice" data-checked={index === day}>
                    {copy.days[index]}
                  </span>
                ))}
              </span>
            </td>
          </tr>
          <tr>
            <th>{copy.weatherCondition}</th>
            <td colSpan={3}>
              <span className="form-choices">
                {WEATHER_CONDITIONS.map((condition) => (
                  <span key={condition} className="form-choice" data-checked={sheet?.weatherCondition === condition}>
                    {copy.weather[condition]}
                  </span>
                ))}
              </span>
              {!sheet?.weatherCondition && content.weather ? <div>{content.weather}</div> : null}
            </td>
          </tr>
          <tr>
            <th>{copy.temperature}</th>
            <td dir="ltr">{sheet?.temperature ?? ""}</td>
            <th>{copy.humidity}</th>
            <td dir="ltr">{sheet?.humidity ?? ""}</td>
          </tr>
        </tbody>
      </table>

      <table>
        <caption className="form-block-title">{t.activities.title} :</caption>
        <thead>
          <tr>
            <th>{t.activities.activity}</th>
            <th>{t.activities.location}</th>
            <th className="form-num">{t.activities.hours}</th>
          </tr>
        </thead>
        <tbody>
          {pad(activities, { activity: null, location: null, hours: null }).map((row, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: printed rows in fixed order.
            <tr key={index}>
              <td>{row.activity ?? " "}</td>
              <td>{row.location ?? ""}</td>
              <td className="form-num">{row.hours ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {list(content.completedActivities).length ? (
        <div className="form-block form-block-start" style={{ marginTop: "3mm" }}>
          <span className="form-block-title">{copy.completedActivities} :</span>
          <div className="form-lines">{list(content.completedActivities).join("\n")}</div>
        </div>
      ) : null}

      <table>
        <caption className="form-block-title">{t.materials.title} :</caption>
        <thead>
          <tr>
            <th>{t.materials.material}</th>
            <th>{t.materials.quantity}</th>
            <th>{t.materials.notes}</th>
          </tr>
        </thead>
        <tbody>
          {pad(sheet?.materials ?? [], { material: null, quantity: null, notes: null }).map((row, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: printed rows in fixed order.
            <tr key={index}>
              <td>{row.material ?? " "}</td>
              <td>{row.quantity ?? ""}</td>
              <td>{row.notes ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table>
        <caption className="form-block-title">
          {t.staff.title} / {t.workers.title} :
        </caption>
        <thead>
          <tr>
            <th>{t.staff.title}</th>
            <th className="form-num">{t.staff.count}</th>
            <th>{t.workers.title}</th>
            <th className="form-num">{t.workers.count}</th>
            <th>{t.workers.notes}</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: peopleRows }, (_, index) => {
            const management = staff[index];
            const worker = workers[index];
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: printed rows in fixed order.
              <tr key={index}>
                <td>{management?.role ?? " "}</td>
                <td className="form-num">{number(management?.count)}</td>
                <td>{worker?.trade ?? ""}</td>
                <td className="form-num">{number(worker?.count)}</td>
                <td>{worker?.notes ?? ""}</td>
              </tr>
            );
          })}
          <tr>
            <th>{copy.total}</th>
            <th className="form-num">{staff.length ? number(staffTotal) : ""}</th>
            <th>{copy.total}</th>
            <th className="form-num">{number(workerTotal)}</th>
            <th />
          </tr>
        </tbody>
      </table>

      <table>
        <caption className="form-block-title">{t.equipment.title} :</caption>
        <thead>
          <tr>
            <th>{t.equipment.name}</th>
            <th className="form-num">{t.equipment.count}</th>
            <th>{t.equipment.location}</th>
            <th>{t.equipment.notes}</th>
          </tr>
        </thead>
        <tbody>
          {pad(equipment, { name: null, count: null, location: null, notes: null }).map((row, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: printed rows in fixed order.
            <tr key={index}>
              <td>{row.name ?? " "}</td>
              <td className="form-num">{number(row.count)}</td>
              <td>{row.location ?? ""}</td>
              <td>{row.notes ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="form-block form-block-start" style={{ marginTop: "4mm" }}>
        <span className="form-block-title">{copy.issuesAndDelays} :</span>
        <div className="form-lines">{issues.join("\n")}</div>
      </div>
      <div className="form-block">
        <span className="form-block-title">{copy.notes} :</span>
        <div className="form-lines">{sheet?.notes ?? ""}</div>
      </div>

      <div className="form-signatures form-signatures-auto">
        <div>
          {copy.signSiteEngineer}
          <SignatureImage image={data.issuedBy?.signature ?? null} />
          <span className="form-sign-who" style={{ borderTop: 0, marginTop: "1mm" }}>
            {data.issuedBy ? (
              <>
                {copy.signedBy}: {data.issuedBy.name} ·{" "}
                <bdi dir="ltr">{projectDay(data.issuedBy.submittedAt, timeZone)}</bdi>
              </>
            ) : (
              " "
            )}
          </span>
          <span>&nbsp;</span>
        </div>
        <div>
          {copy.signContractor}
          <SignatureImage image={null} />
          <span className="form-sign-who" style={{ borderTop: 0, marginTop: "1mm" }}>
            {" "}
          </span>
          <span>&nbsp;</span>
        </div>
        <div>
          {copy.signConsultant}
          <SignatureImage image={null} />
          <span className="form-sign-who" style={{ borderTop: 0, marginTop: "1mm" }}>
            {" "}
          </span>
          <span>&nbsp;</span>
        </div>
      </div>

      <FormLetterheadFooter party={letterhead?.contractor} locale={locale} />
    </article>
  );
}

export function PrintableDailyReport({
  locale,
  report,
  letterhead,
  timeZone,
  backHref,
}: {
  locale: DashboardLocale;
  report: PrintableReport | null;
  letterhead: ContractLetterhead | null;
  timeZone: string;
  backHref: string;
}) {
  const copy = dailyReportSheetCopy[locale];
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!report) {
    return (
      <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="p-4 md:p-6">
        <Card>
          <CardHeader>
            <CardTitle>{copy.printTitle}</CardTitle>
            <CardDescription>{copy.loadFailed}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const paper = <DailyReportSheetPaper locale={locale} data={report} letterhead={letterhead} timeZone={timeZone} />;
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"} className="flex flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => window.print()}>
          {copy.print}
        </Button>
        <Button asChild variant="outline">
          <Link href={backHref}>{copy.back}</Link>
        </Button>
        <p className="text-muted-foreground text-sm">{copy.printHint}</p>
      </div>
      <div className="form-paper-preview">{paper}</div>
      {mounted ? createPortal(<div data-form-print-root>{paper}</div>, document.body) : null}
    </div>
  );
}
