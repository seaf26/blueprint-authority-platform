"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  type ChecklistLine,
  COMPUTED_DECIMALS,
  type ColumnDef,
  chosenOf,
  computedCell,
  type FieldDef,
  type FieldValue,
  type FormValues,
  formatNumber,
  label,
  type Option,
  siteFormsCopy,
  type TableRow,
  type WorkItemOption,
  workItemOf,
} from "@/lib/site/forms/site-forms";

const INPUT_TYPES: Record<string, string> = { date: "date", time: "time" };

const selectClass = "min-h-9 w-full rounded-md border bg-background px-2 py-1 text-sm disabled:opacity-70";

function numberFromInput(raw: string, decimals: number): number | null {
  if (raw.trim() === "") return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** decimals;
  return Math.max(0, Math.round(value * factor) / factor);
}

function textOrNull(raw: string): string | null {
  return raw === "" ? null : raw;
}

function ChoiceBoxes({
  name,
  options,
  multiple,
  value,
  locale,
  onChange,
}: {
  name: string;
  options: Option[];
  multiple: boolean;
  value: FieldValue;
  locale: DashboardLocale;
  onChange: (next: FieldValue) => void;
}) {
  const chosen = chosenOf(value);
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2">
      {options.map((option) => {
        const checked = chosen.includes(option.value);
        return (
          <label key={option.value} className="flex items-center gap-2 text-sm">
            <input
              type={multiple ? "checkbox" : "radio"}
              name={name}
              checked={checked}
              onChange={() => {
                if (multiple) {
                  onChange(checked ? chosen.filter((one) => one !== option.value) : [...chosen, option.value]);
                } else {
                  onChange(option.value);
                }
              }}
              onClick={() => {
                if (!multiple && checked) onChange(null);
              }}
            />
            {label(option.label, locale)}
          </label>
        );
      })}
    </div>
  );
}

function CellInput({
  column,
  value,
  row,
  values,
  locale,
  onChange,
}: {
  column: ColumnDef;
  value: FieldValue;
  row: TableRow;
  values: FormValues;
  locale: DashboardLocale;
  onChange: (next: string | number | null) => void;
}) {
  const name = label(column.label, locale);
  if (column.kind === "computed") {
    return (
      <span className="text-muted-foreground block px-1 py-2 text-sm">
        {formatNumber(computedCell(column.key, row, values), locale, COMPUTED_DECIMALS[column.key])}
      </span>
    );
  }
  if (column.kind === "choice") {
    return (
      <select
        aria-label={name}
        className={selectClass}
        value={typeof value === "string" ? value : ""}
        onChange={(event) => onChange(textOrNull(event.target.value))}
      >
        <option value="" />
        {column.options.map((option) => (
          <option key={option.value} value={option.value}>
            {label(option.label, locale)}
          </option>
        ))}
      </select>
    );
  }
  if (column.kind === "number") {
    return (
      <Input
        aria-label={name}
        type="number"
        inputMode="decimal"
        min={0}
        step={column.decimals > 0 ? 1 / 10 ** column.decimals : 1}
        value={typeof value === "number" ? String(value) : ""}
        onChange={(event) => onChange(numberFromInput(event.target.value, column.decimals))}
      />
    );
  }
  return (
    <Input
      aria-label={name}
      type={INPUT_TYPES[column.kind] ?? "text"}
      maxLength={column.kind === "text" ? column.max : undefined}
      value={typeof value === "string" ? value : ""}
      onChange={(event) => onChange(textOrNull(event.target.value))}
    />
  );
}

function FieldTitle({ field, locale }: { field: FieldDef; locale: DashboardLocale }) {
  return (
    <span className="text-sm font-medium">
      {label(field.label, locale)}
      {field.required ? <span className="text-destructive"> *</span> : null}
    </span>
  );
}

/**
 * The fill-in screen of one part of a site form, drawn from its definition. `onChange` receives an update built on
 * the latest values, so quick edits never overwrite each other.
 */
export function SiteFormFields({
  idPrefix,
  fields,
  values,
  locale,
  disabled,
  onChange,
  workItems = [],
}: {
  idPrefix: string;
  fields: FieldDef[];
  values: FormValues;
  locale: DashboardLocale;
  disabled: boolean;
  onChange: (update: (current: FormValues) => FormValues) => void;
  /** The contract's BOQ lines for a BOQ item field. */
  workItems?: WorkItemOption[];
}) {
  const copy = siteFormsCopy[locale];
  const set = (key: string, next: FieldValue) => onChange((current) => ({ ...current, [key]: next }));

  return (
    <fieldset className="grid gap-4 sm:grid-cols-2" disabled={disabled}>
      {fields.map((field) => {
        const id = `${idPrefix}-${field.key}`;
        const value = values[field.key] ?? null;
        switch (field.kind) {
          case "note":
            return (
              <p key={field.key} className="text-muted-foreground border-s-2 ps-3 text-sm sm:col-span-2">
                {label(field.label, locale)}
              </p>
            );
          case "text":
          case "date":
          case "time":
            return (
              <label key={field.key} htmlFor={id} className="flex flex-col gap-1.5">
                <FieldTitle field={field} locale={locale} />
                <Input
                  id={id}
                  type={field.kind === "text" ? "text" : field.kind}
                  maxLength={field.kind === "text" ? field.max : undefined}
                  value={typeof value === "string" ? value : ""}
                  onChange={(event) => set(field.key, textOrNull(event.target.value))}
                />
              </label>
            );
          case "number":
            return (
              <label key={field.key} htmlFor={id} className="flex flex-col gap-1.5">
                <FieldTitle field={field} locale={locale} />
                <Input
                  id={id}
                  type="number"
                  inputMode="decimal"
                  min={field.min}
                  max={field.max}
                  step={field.decimals > 0 ? 1 / 10 ** field.decimals : 1}
                  value={typeof value === "number" ? String(value) : ""}
                  onChange={(event) => set(field.key, numberFromInput(event.target.value, field.decimals))}
                />
              </label>
            );
          case "workItem": {
            const chosen = workItemOf(value);
            const known = chosen === null || workItems.some((item) => item.id === chosen.id);
            return (
              <label key={field.key} htmlFor={id} className="flex flex-col gap-1.5 sm:col-span-2">
                <FieldTitle field={field} locale={locale} />
                <select
                  id={id}
                  className={selectClass}
                  value={chosen?.id ?? ""}
                  onChange={(event) => {
                    const item = workItems.find((one) => one.id === event.target.value);
                    set(field.key, item ? { id: item.id, code: item.code } : null);
                  }}
                >
                  <option value="">{copy.noWorkItem}</option>
                  {known ? null : <option value={chosen.id}>{chosen.code}</option>}
                  {workItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {`${item.code} — ${item.description.slice(0, 90)}${item.unit ? ` (${item.unit})` : ""}`}
                    </option>
                  ))}
                </select>
              </label>
            );
          }
          case "longtext":
            return (
              <label key={field.key} htmlFor={id} className="flex flex-col gap-1.5 sm:col-span-2">
                <FieldTitle field={field} locale={locale} />
                <Textarea
                  id={id}
                  rows={3}
                  maxLength={field.max}
                  value={typeof value === "string" ? value : ""}
                  onChange={(event) => set(field.key, textOrNull(event.target.value))}
                />
              </label>
            );
          case "choice":
            return (
              <div key={field.key} className="flex flex-col gap-1.5 sm:col-span-2">
                <FieldTitle field={field} locale={locale} />
                <ChoiceBoxes
                  name={id}
                  options={field.options}
                  multiple={field.multiple}
                  value={value}
                  locale={locale}
                  onChange={(next) => set(field.key, next)}
                />
              </div>
            );
          case "counts": {
            const counts = (value ?? {}) as Record<string, number | null>;
            const total = field.cells.reduce((sum, cell) => sum + (counts[cell.key] ?? 0), 0);
            return (
              <div key={field.key} className="flex flex-col gap-1.5 sm:col-span-2">
                <FieldTitle field={field} locale={locale} />
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                  {field.cells.map((cell) => (
                    <label key={cell.key} htmlFor={`${id}-${cell.key}`} className="flex flex-col gap-1 text-xs">
                      {label(cell.label, locale)}
                      <Input
                        id={`${id}-${cell.key}`}
                        type="number"
                        min={0}
                        step={1}
                        value={typeof counts[cell.key] === "number" ? String(counts[cell.key]) : ""}
                        onChange={(event) => {
                          const next = numberFromInput(event.target.value, 0);
                          onChange((current) => ({
                            ...current,
                            [field.key]: {
                              ...((current[field.key] ?? {}) as Record<string, number | null>),
                              [cell.key]: next,
                            },
                          }));
                        }}
                      />
                    </label>
                  ))}
                  <div className="flex flex-col gap-1 text-xs">
                    {copy.total}
                    <span className="rounded-md border px-3 py-2 text-sm">{formatNumber(total, locale)}</span>
                  </div>
                </div>
              </div>
            );
          }
          case "table": {
            const rows = Array.isArray(value) ? (value as TableRow[]) : [];
            const setRows = (update: (current: TableRow[]) => TableRow[]) =>
              onChange((current) => ({
                ...current,
                [field.key]: update(Array.isArray(current[field.key]) ? (current[field.key] as TableRow[]) : []),
              }));
            const blankRow = (): TableRow =>
              Object.fromEntries(
                field.columns.filter((column) => column.kind !== "computed").map((column) => [column.key, null]),
              );
            return (
              <div key={field.key} className="flex flex-col gap-2 sm:col-span-2">
                <FieldTitle field={field} locale={locale} />
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[36rem] border-collapse text-sm">
                    <thead>
                      <tr>
                        {field.columns.map((column) => (
                          <th key={column.key} className="border-b px-1 py-1 text-start text-xs font-medium">
                            {label(column.label, locale)}
                          </th>
                        ))}
                        <th className="border-b" />
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, index) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: rows have no id; order is the identity.
                        <tr key={index}>
                          {field.columns.map((column) => (
                            <td key={column.key} className="px-1 py-1 align-top">
                              <CellInput
                                column={column}
                                value={row[column.key] ?? null}
                                row={row}
                                values={values}
                                locale={locale}
                                onChange={(next) =>
                                  setRows((current) =>
                                    current.map((one, at) => (at === index ? { ...one, [column.key]: next } : one)),
                                  )
                                }
                              />
                            </td>
                          ))}
                          <td className="px-1 py-1 align-top">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setRows((current) => current.filter((_, at) => at !== index))}
                            >
                              {copy.removeRow}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={rows.length >= field.maxRows}
                    onClick={() => setRows((current) => [...current, blankRow()])}
                  >
                    {copy.addRow}
                  </Button>
                </div>
              </div>
            );
          }
          case "checklist": {
            const lines = (value ?? {}) as Record<string, ChecklistLine>;
            const setLine = (key: string, change: Partial<ChecklistLine>) =>
              onChange((current) => {
                const all = { ...((current[field.key] ?? {}) as Record<string, ChecklistLine>) };
                const next: ChecklistLine = { ...(all[key] ?? { result: null, remarks: null }), ...change };
                if (next.result === null && next.remarks === null) delete all[key];
                else all[key] = next;
                return { ...current, [field.key]: all };
              });
            let lastGroup: string | null = null;
            return (
              <div key={field.key} className="flex flex-col gap-2 sm:col-span-2">
                <FieldTitle field={field} locale={locale} />
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[36rem] border-collapse text-sm">
                    <thead>
                      <tr>
                        <th className="border-b px-1 py-1 text-start text-xs font-medium">{copy.item}</th>
                        <th className="border-b px-1 py-1 text-start text-xs font-medium">{copy.result}</th>
                        <th className="border-b px-1 py-1 text-start text-xs font-medium">{copy.remarks}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {field.items.flatMap((item) => {
                        const group = item.group ? label(item.group, locale) : null;
                        const heading =
                          group && group !== lastGroup ? (
                            <tr key={`${item.key}-group`}>
                              <th colSpan={3} className="bg-muted px-1 py-1 text-start text-xs font-semibold">
                                {group}
                              </th>
                            </tr>
                          ) : null;
                        lastGroup = group;
                        const line = lines[item.key];
                        return [
                          heading,
                          <tr key={item.key}>
                            <td className="px-1 py-1">{label(item.label, locale)}</td>
                            <td className="px-1 py-1">
                              <ChoiceBoxes
                                name={`${id}-${item.key}`}
                                options={item.results ?? field.results}
                                multiple={false}
                                value={line?.result ?? null}
                                locale={locale}
                                onChange={(next) =>
                                  setLine(item.key, { result: typeof next === "string" ? next : null })
                                }
                              />
                            </td>
                            <td className="px-1 py-1">
                              <Input
                                aria-label={`${label(item.label, locale)} — ${copy.remarks}`}
                                maxLength={300}
                                value={line?.remarks ?? ""}
                                onChange={(event) => setLine(item.key, { remarks: textOrNull(event.target.value) })}
                              />
                            </td>
                          </tr>,
                        ];
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          }
          default:
            return null;
        }
      })}
    </fieldset>
  );
}
