"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import { tableToXlsx } from "@/lib/boq-sheet.mjs";
import {
  ACCOUNTING_PATH,
  type AccountingFile,
  day,
  fileRows,
  type MonthlyFiles,
  moment,
  monthName,
  nameOf,
  whole,
} from "@/lib/company/accounting";
import { accountingError, put } from "@/lib/i18n/accounting-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

import {
  AccountantChecks,
  box,
  Fact,
  Facts,
  Field,
  Money,
  NoteLine,
  tall,
  useAccountingSend,
} from "../accounting-parts";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Every month from the first one the books keep to this one, newest first. */
function monthsBetween(first: string, last: string): string[] {
  const months: string[] = [];
  let [year, month] = last.split("-").map(Number);
  while (year && month && months.length < 120) {
    const value = `${year}-${String(month).padStart(2, "0")}`;
    if (value < first) break;
    months.push(value);
    [year, month] = month === 1 ? [year - 1, 12] : [year, month - 1];
  }
  return months;
}

export function FileBoard({ locale, data }: { locale: DashboardLocale; data: MonthlyFiles }) {
  const { copy, busy, note, setNote, send } = useAccountingSend(locale);
  const words = copy.file;
  const router = useRouter();
  const [loading, setLoading] = useState<string | null>(null);
  const next = data.next;
  const missing = next
    ? [
        next.listApproved ? null : { text: words.needsApproval, path: "/accounts" },
        next.withoutCode.length === 0
          ? null
          : {
              text: put(words.needsCodes, {
                names: next.withoutCode.map((one) => nameOf(one, locale)).join(locale === "ar" ? "، " : ", "),
              }),
              path: "/accounts",
            },
        next.unsplit === 0
          ? null
          : { text: put(words.needsParts, { count: whole(next.unsplit, locale) }), path: "/money-due" },
      ].filter((one) => one !== null)
    : [];

  /** The rows come from the locked file, so the same file can be downloaded again at any time. */
  async function download(id: string) {
    setLoading(id);
    setNote(null);
    try {
      const response = await fetch(`/api/company/accounting/monthly-files/${id}`, { credentials: "same-origin" });
      const payload = (await response.json().catch(() => null)) as { data?: AccountingFile; code?: string } | null;
      if (!response.ok || !payload?.data) {
        return setNote({ tone: "bad", text: accountingError(copy, payload?.code ?? null) });
      }
      const file = payload.data;
      const bytes = tableToXlsx(words.sheet, words.columns, fileRows(file, locale, words.kinds), {
        rtl: locale === "ar",
        widths: [10, 12, 20, 14, 30, 16, 16, 34, 28, 18],
      });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: XLSX_TYPE }));
      link.download = `accounting-${file.month}-${file.number}.xlsx`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      setNote({ tone: "bad", text: copy.needsSignal });
    } finally {
      setLoading(null);
    }
  }

  async function make() {
    if (!next) return;
    const sent = await send("/monthly-files", "POST", {
      month: data.month,
      entries: next.entries.length,
      totalMinor: next.totalMinor,
    });
    if (sent.status === "saved") await download(sent.data.id);
  }

  return (
    <>
      <NoteLine note={note} />
      {next ? (
        <PageSection title={words.next}>
          <div className="flex flex-col gap-5">
            <div className="max-w-xs">
              <Field label={words.month}>
                <select
                  className={box}
                  value={data.month}
                  onChange={(event) => router.push(`${ACCOUNTING_PATH}/monthly-file?month=${event.target.value}`)}
                >
                  {monthsBetween(data.firstMonth, data.thisMonth).map((month) => (
                    <option key={month} value={month}>
                      {monthName(month, locale)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <p className="text-muted-foreground text-sm">
              {next.entries.length === 0
                ? words.nothing
                : put(words.nextHelp, { month: monthName(data.month, locale) })}
            </p>
            {next.entries.length === 0 ? null : (
              <>
                <Facts>
                  <Fact label={words.sheet}>{whole(next.entries.length, locale)}</Fact>
                  <Fact label={copy.total}>
                    <Money minor={next.totalMinor} locale={locale} />
                  </Fact>
                </Facts>
                <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border text-sm">
                  {next.entries.map((entry, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: the list is replaced as a whole and never reordered.
                    <li key={index} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 p-3">
                      <span className="min-w-0">
                        <span className="font-medium">{words.kinds[entry.kind] ?? entry.kind}</span>
                        <span className="text-muted-foreground">
                          {" · "}
                          {day(entry.date, locale)}
                          {[entry.party, entry.reference].filter(Boolean).map((text) => (
                            <span key={text}>
                              {" · "}
                              <bdi>{text}</bdi>
                            </span>
                          ))}
                        </span>
                      </span>
                      <Money minor={entry.totalMinor} locale={locale} />
                    </li>
                  ))}
                </ul>
              </>
            )}
            {next.entries.length > 0 ? <AccountantChecks locale={locale} /> : null}
            {missing.length > 0 ? (
              <div className="border-warning bg-warning-bg rounded-md border-s-4 p-4 text-sm">
                <p className="font-medium">{words.notReady}</p>
                <ul className="mt-2 list-disc ps-5">
                  {missing.map((one) => (
                    <li key={one.text}>
                      <Link
                        className="underline underline-offset-4"
                        href={`${ACCOUNTING_PATH}${one.path}`}
                        prefetch={false}
                      >
                        {one.text}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : next.entries.length > 0 ? (
              <div className="flex flex-col gap-2">
                <div>
                  <Button className={tall} disabled={busy || loading !== null} onClick={() => void make()}>
                    {busy ? copy.saving : words.make}
                  </Button>
                </div>
                <p className="text-muted-foreground text-xs">{words.makeHelp}</p>
              </div>
            ) : null}
          </div>
        </PageSection>
      ) : null}

      <PageSection title={words.made}>
        {data.files.length === 0 ? (
          <p className="text-muted-foreground text-sm">{words.noFiles}</p>
        ) : (
          <ul className="divide-y">
            {data.files.map((file) => (
              <li key={file.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium">
                    {put(words.number, { number: whole(file.number, locale) })} · {monthName(file.month, locale)}
                  </p>
                  <p className="text-muted-foreground">
                    {put(words.entries, { count: whole(file.entries, locale) })} ·{" "}
                    <Money minor={file.totalMinor} locale={locale} />
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {put(words.madeBy, { name: file.madeBy ?? "—", when: moment(file.madeAt, locale) })}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {file.importedAt ? <StatusBadge status="approved">{words.imported}</StatusBadge> : null}
                  {data.canMake ? (
                    <Button
                      variant="outline"
                      className={tall}
                      disabled={loading !== null}
                      onClick={() => void download(file.id)}
                    >
                      {words.download}
                    </Button>
                  ) : null}
                  {data.canMake && !file.importedAt ? (
                    <Button
                      variant="ghost"
                      className={tall}
                      disabled={busy}
                      onClick={() => void send(`/monthly-files/${file.id}/imported`, "POST", {})}
                    >
                      {words.markImported}
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </PageSection>
    </>
  );
}
