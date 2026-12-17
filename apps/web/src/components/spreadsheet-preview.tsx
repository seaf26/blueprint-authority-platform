"use client";

import { useEffect, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  columnLetter,
  formatSpreadsheetCell,
  readSpreadsheetPreview,
  type SpreadsheetPreviewResult,
} from "@/lib/files/spreadsheet-preview.mjs";
import { interpolate } from "@/lib/i18n/dashboard-locale";
import { spreadsheetPreviewCopy } from "@/lib/i18n/spreadsheet-preview-copy";

/**
 * View-only Excel viewer (owner request 17 Dec 2026): sheet tabs and a grid with column letters and row numbers.
 * The file is read in the browser; nothing is sent anywhere and nothing can be changed.
 */
export function SpreadsheetPreview({
  bytes,
  locale,
  loadingText,
}: {
  bytes: ArrayBuffer | Uint8Array;
  locale: "en" | "ar";
  loadingText: string;
}) {
  const copy = spreadsheetPreviewCopy[locale];
  const [result, setResult] = useState<SpreadsheetPreviewResult | null>(null);
  const [active, setActive] = useState(0);
  const tabsId = useId();

  useEffect(() => {
    let current = true;
    setResult(null);
    setActive(0);
    readSpreadsheetPreview(bytes).then(
      (value) => {
        if (current) setResult(value);
      },
      () => {
        if (current) setResult({ status: "unsupported", reason: "not-a-workbook" });
      },
    );
    return () => {
      current = false;
    };
  }, [bytes]);

  const count = (value: number) => new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(value);

  if (!result) {
    return (
      <p role="status" className="text-muted-foreground rounded-lg border p-4 text-sm">
        {loadingText}
      </p>
    );
  }
  if (result.status === "unsupported") {
    return (
      <p role="status" className="text-muted-foreground rounded-lg border p-4 text-sm">
        {result.reason === "xls" ? copy.oldExcel : copy.notReadable}
      </p>
    );
  }

  const sheet = result.sheets[Math.min(active, result.sheets.length - 1)];
  const columnCount = sheet.rows.reduce((widest, row) => Math.max(widest, row.length), 0);

  return (
    <div className="grid gap-2" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      {result.sheets.length > 1 ? (
        <div role="tablist" aria-label={copy.sheets} className="flex flex-wrap gap-1">
          {result.sheets.map((item, index) => (
            <Button
              key={`${index}:${item.name}`}
              type="button"
              size="sm"
              role="tab"
              id={`${tabsId}-tab-${index}`}
              aria-selected={index === active}
              aria-controls={`${tabsId}-panel`}
              variant={index === active ? "secondary" : "ghost"}
              onClick={() => setActive(index)}
            >
              <bdi>{item.name || `${index + 1}`}</bdi>
            </Button>
          ))}
        </div>
      ) : null}
      <p className="text-muted-foreground text-xs">{copy.viewOnly}</p>
      {sheet.cutRows ? (
        <p className="text-muted-foreground text-xs">
          {interpolate(copy.cutRows, { shown: count(sheet.rows.length), total: count(sheet.rowCount) })}
        </p>
      ) : null}
      {sheet.cutColumns ? (
        <p className="text-muted-foreground text-xs">
          {interpolate(copy.cutColumns, { shown: count(columnCount), total: count(sheet.columnCount) })}
        </p>
      ) : null}
      <section
        key={active}
        id={`${tabsId}-panel`}
        aria-label={interpolate(copy.tableLabel, { name: sheet.name })}
        className="bg-background max-h-[min(75vh,900px)] overflow-auto rounded-lg border"
      >
        {sheet.rows.length === 0 ? (
          <p className="text-muted-foreground p-4 text-sm">{copy.emptySheet}</p>
        ) : (
          <table
            className="border-separate border-spacing-0 text-sm"
            aria-label={interpolate(copy.tableLabel, { name: sheet.name })}
          >
            <thead>
              <tr>
                <th className="bg-muted text-muted-foreground sticky top-0 start-0 z-20 min-w-10 border-e border-b px-2 py-1 text-xs font-normal" />
                {Array.from({ length: columnCount }, (_, columnIndex) => (
                  <th
                    // biome-ignore lint/suspicious/noArrayIndexKey: columns are fixed positions in the sheet.
                    key={columnIndex}
                    scope="col"
                    dir="ltr"
                    className="bg-muted text-muted-foreground sticky top-0 z-10 min-w-24 border-e border-b px-2 py-1 text-center text-xs font-normal"
                  >
                    {columnLetter(columnIndex)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((row, rowIndex) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: rows are fixed positions in the sheet.
                <tr key={rowIndex}>
                  <th
                    scope="row"
                    dir="ltr"
                    className="bg-muted text-muted-foreground sticky start-0 z-10 border-e border-b px-2 py-1 text-center text-xs font-normal tabular-nums"
                  >
                    {rowIndex + 1}
                  </th>
                  {Array.from({ length: columnCount }, (_, columnIndex) => {
                    const cell = formatSpreadsheetCell(row[columnIndex], locale);
                    const nextEmpty = columnIndex + 1 >= columnCount || row[columnIndex + 1] == null;
                    if (!cell.numeric && cell.text !== "" && nextEmpty && !cell.text.includes("\n")) {
                      // Like Excel: text spills over the empty cells after it instead of widening its column.
                      return (
                        <td
                          // biome-ignore lint/suspicious/noArrayIndexKey: cells are fixed positions in the sheet.
                          key={columnIndex}
                          className="relative min-w-24 border-e border-b px-2 py-1 align-top"
                        >
                          <div className="relative z-[1] w-0 whitespace-nowrap">
                            <bdi>{cell.text}</bdi>
                          </div>
                        </td>
                      );
                    }
                    return (
                      <td
                        // biome-ignore lint/suspicious/noArrayIndexKey: cells are fixed positions in the sheet.
                        key={columnIndex}
                        dir={cell.numeric ? "ltr" : "auto"}
                        className={`border-e border-b px-2 py-1 align-top break-words whitespace-pre-wrap ${
                          cell.numeric
                            ? "text-end whitespace-nowrap tabular-nums"
                            : cell.text.length > 40
                              ? "min-w-64 max-w-96"
                              : "min-w-24 max-w-96"
                        }`}
                      >
                        {cell.text}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
