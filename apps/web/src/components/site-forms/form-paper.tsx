import type { ReactNode } from "react";

import {
  type ContractLetterhead,
  FormLetterheadFooter,
  letterheadName,
  PartyMark,
} from "@/components/print/letterhead";
import { SignatureImage } from "@/components/site-forms/signature-image";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  type ChecklistLine,
  COMPUTED_DECIMALS,
  chosenOf,
  computedCell,
  type FieldDef,
  type FormDefinition,
  type FormValues,
  formatNumber,
  label,
  projectDay,
  type Section,
  type SiteForm,
  siteFormsCopy,
  type TableRow,
  withDefaults,
  workItemOf,
} from "@/lib/site/forms/site-forms";

const SHORT_KINDS = new Set(["text", "date", "time", "number", "workItem"]);

function printedValue(field: FieldDef, value: unknown, locale: DashboardLocale): string {
  if (value === null || value === undefined) return "";
  if (field.kind === "number" && typeof value === "number") return formatNumber(value, locale);
  if (field.kind === "workItem") return workItemOf(value)?.code ?? "";
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function Choices({
  options,
  chosen,
  locale,
}: {
  options: { value: string; label: { en: string; ar: string } }[];
  chosen: string[];
  locale: DashboardLocale;
}) {
  return (
    <span className="form-choices">
      {options.map((option) => (
        <span key={option.value} className="form-choice" data-checked={chosen.includes(option.value)}>
          {label(option.label, locale)}
        </span>
      ))}
    </span>
  );
}

function blankCellsRow(count: number, key: string) {
  return (
    <tr key={key}>
      {Array.from({ length: count }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: blank printed cells.
        <td key={index}>&nbsp;</td>
      ))}
    </tr>
  );
}

/** One part (content, reply or close) of a form, printed in the order of its definition. */
function PrintedPart({ fields, values, locale }: { fields: FieldDef[]; values: FormValues; locale: DashboardLocale }) {
  const copy = siteFormsCopy[locale];
  const out: ReactNode[] = [];
  let shortRun: FieldDef[] = [];
  const flush = () => {
    if (shortRun.length === 0) return;
    const run = shortRun;
    shortRun = [];
    out.push(
      <div key={`fields-${run[0].key}`} className="form-fields" style={{ marginTop: "3mm" }}>
        {run.map((field) => (
          <div key={field.key} className="form-field">
            <span>{label(field.label, locale)} :</span>
            <span
              dir={field.kind === "text" ? undefined : "ltr"}
              style={field.kind === "text" ? undefined : { textAlign: locale === "ar" ? "right" : "left" }}
            >
              {printedValue(field, values[field.key], locale)}
            </span>
          </div>
        ))}
      </div>,
    );
  };

  for (const field of fields) {
    if (SHORT_KINDS.has(field.kind)) {
      shortRun.push(field);
      continue;
    }
    flush();
    const value = values[field.key];
    const title = label(field.label, locale);
    switch (field.kind) {
      case "note":
        out.push(
          <p key={field.key} className="form-note">
            {title}
          </p>,
        );
        break;
      case "longtext":
        out.push(
          <div key={field.key} className="form-block form-block-start" style={{ marginTop: "3mm" }}>
            <span className="form-block-title">{title} :</span>
            <div className="form-lines">{typeof value === "string" ? value : ""}</div>
          </div>,
        );
        break;
      case "choice": {
        const chosen = chosenOf(value);
        out.push(
          <div key={field.key} className="form-field" style={{ marginTop: "3mm" }}>
            <span>{title} :</span>
            <Choices options={field.options} chosen={chosen} locale={locale} />
          </div>,
        );
        break;
      }
      case "counts": {
        const counts = (value ?? {}) as Record<string, number | null>;
        const anyFilled = field.cells.some((cell) => typeof counts[cell.key] === "number");
        const total = field.cells.reduce((sum, cell) => sum + (counts[cell.key] ?? 0), 0);
        out.push(
          <table key={field.key}>
            <caption className="form-block-title">{title} :</caption>
            <thead>
              <tr>
                {field.cells.map((cell) => (
                  <th key={cell.key} className="form-num">
                    {label(cell.label, locale)}
                  </th>
                ))}
                <th className="form-num">{copy.total}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                {field.cells.map((cell) => (
                  <td key={cell.key} className="form-num">
                    {formatNumber(counts[cell.key], locale) || " "}
                  </td>
                ))}
                <td className="form-num">{anyFilled ? formatNumber(total, locale) : ""}</td>
              </tr>
            </tbody>
          </table>,
        );
        break;
      }
      case "table": {
        const rows = Array.isArray(value) ? (value as TableRow[]) : [];
        const blanks = Math.max(0, field.printRows - rows.length);
        out.push(
          <table key={field.key}>
            <caption className="form-block-title">{title} :</caption>
            <thead>
              <tr>
                {field.columns.map((column) => (
                  <th
                    key={column.key}
                    className={column.kind === "number" || column.kind === "computed" ? "form-num" : undefined}
                  >
                    {label(column.label, locale)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: printed rows in fixed order.
                <tr key={index}>
                  {field.columns.map((column) => {
                    const cell =
                      column.kind === "computed" ? computedCell(column.key, row, values) : (row[column.key] ?? null);
                    let text = "";
                    if (typeof cell === "number")
                      text = formatNumber(
                        cell,
                        locale,
                        column.kind === "computed" ? COMPUTED_DECIMALS[column.key] : undefined,
                      );
                    else if (column.kind === "choice" && typeof cell === "string") {
                      const option = column.options.find((one) => one.value === cell);
                      text = option ? label(option.label, locale) : cell;
                    } else if (typeof cell === "string") text = cell;
                    const numeric = column.kind === "number" || column.kind === "computed";
                    return (
                      <td
                        key={column.key}
                        className={numeric ? "form-num" : undefined}
                        dir={column.kind === "date" || column.kind === "time" ? "ltr" : undefined}
                      >
                        {text || " "}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {Array.from({ length: blanks }, (_, index) => blankCellsRow(field.columns.length, `blank-${index}`))}
            </tbody>
            {field.columns.some((column) => column.key === "strength") && rows.length > 0 ? (
              <tfoot>
                <tr>
                  <th colSpan={field.columns.length}>
                    {locale === "ar" ? "متوسط مقاومة الضغط" : "Average compressive strength"} :{" "}
                    {formatNumber(
                      (() => {
                        const values = rows
                          .map((row) => computedCell("strength", row))
                          .filter((one): one is number => one !== null);
                        return values.length
                          ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10
                          : null;
                      })(),
                      locale,
                      1,
                    )}{" "}
                    N/mm²
                  </th>
                </tr>
              </tfoot>
            ) : null}
          </table>,
        );
        break;
      }
      case "checklist": {
        const lines = (value ?? {}) as Record<string, ChecklistLine>;
        let lastGroup: string | null = null;
        out.push(
          <table key={field.key}>
            <caption className="form-block-title">{title} :</caption>
            <thead>
              <tr>
                <th>{copy.item}</th>
                <th>{copy.result}</th>
                <th>{copy.remarks}</th>
              </tr>
            </thead>
            <tbody>
              {field.items.flatMap((item) => {
                const group = item.group ? label(item.group, locale) : null;
                const heading =
                  group && group !== lastGroup ? (
                    <tr key={`${item.key}-group`} className="form-group-row">
                      <th colSpan={3}>{group}</th>
                    </tr>
                  ) : null;
                lastGroup = group;
                const line = lines[item.key];
                return [
                  heading,
                  <tr key={item.key}>
                    <td>{label(item.label, locale)}</td>
                    <td>
                      <Choices
                        options={item.results ?? field.results}
                        chosen={line?.result ? [line.result] : []}
                        locale={locale}
                      />
                    </td>
                    <td>{line?.remarks ?? ""}</td>
                  </tr>,
                ];
              })}
            </tbody>
          </table>,
        );
        break;
      }
      default:
        break;
    }
  }
  flush();
  return <>{out}</>;
}

/**
 * A site form on its A4 paper layout: the consultant's mark on the left and the owner's on the right (as on the AMC
 * sheets, in both languages), the parties and number, each part of the form, signature lines carrying who did each
 * step in the system, the distribution line and the consultant's contact lines.
 */
export function SiteFormPaper({
  definition,
  form,
  letterhead,
  locale,
  timeZone,
}: {
  definition: FormDefinition;
  form: SiteForm;
  letterhead: ContractLetterhead | null;
  locale: DashboardLocale;
  timeZone: string;
}) {
  const dateOnly = (iso: string | null) => projectDay(iso, timeZone);
  const copy = siteFormsCopy[locale];
  const consultant = letterhead?.consultants[0] ?? null;
  const parts: { section: Section; values: FormValues | null }[] = [{ section: "content", values: form.content }];
  if (definition.responder) parts.push({ section: "reply", values: form.reply });
  if (definition.closes) parts.push({ section: "close", values: form.close });
  const stepWho: Record<Section, { who: string; at: string; image: string | null } | null> = {
    content:
      form.state === "draft"
        ? null
        : { who: form.createdBy.name, at: dateOnly(form.submittedAt), image: form.createdBy.signature ?? null },
    reply: form.repliedBy
      ? { who: form.repliedBy.name, at: dateOnly(form.repliedAt), image: form.repliedBy.signature ?? null }
      : null,
    close: form.closedBy
      ? { who: form.closedBy.name, at: dateOnly(form.closedAt), image: form.closedBy.signature ?? null }
      : null,
  };
  const number = form.formNumber === null ? "" : `${definition.code}-${String(form.formNumber).padStart(3, "0")}`;
  const otherTitle = locale === "ar" ? definition.title.en : definition.title.ar;

  return (
    <article className="form-sheet" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <header className="form-letterhead" dir="ltr">
        <PartyMark party={consultant ?? letterhead?.contractor} locale={locale} align="start" />
        <PartyMark party={letterhead?.owner} locale={locale} align="end" />
      </header>
      <h1>{label(definition.title, locale)}</h1>
      <p className="form-subtitle">({otherTitle})</p>
      {form.state === "draft" ? <p className="form-subtitle">{copy.draftMark}</p> : null}

      <div className="form-fields">
        <div className="form-field">
          <span>{copy.project} :</span>
          <span>{letterhead?.project.label ?? ""}</span>
        </div>
        <div className="form-field">
          <span>{copy.owner} :</span>
          <span>{letterheadName(letterhead?.owner, locale)}</span>
        </div>
        <div className="form-field">
          <span>{copy.consultant} :</span>
          <span>{letterhead?.consultants.map((party) => letterheadName(party, locale)).join("، ") ?? ""}</span>
        </div>
        <div className="form-field">
          <span>{copy.contractor} :</span>
          <span>{letterheadName(letterhead?.contractor, locale)}</span>
        </div>
        <div className="form-field">
          <span>{copy.formNo} :</span>
          <span dir="ltr" style={{ textAlign: locale === "ar" ? "right" : "left" }}>
            {number}
          </span>
        </div>
        <div className="form-field">
          <span>{copy.issued} :</span>
          <span dir="ltr" style={{ textAlign: locale === "ar" ? "right" : "left" }}>
            {dateOnly(form.submittedAt ?? form.createdAt)}
          </span>
        </div>
      </div>

      {parts.map(({ section, values }) => (
        <section key={section}>
          {section !== "content" ? (
            <h2 className="form-part-title">
              {copy.sections[section]} —{" "}
              {copy.parties[section === "reply" ? (definition.responder ?? "consultant") : definition.opener]}
            </h2>
          ) : null}
          <PrintedPart
            fields={definition.sections[section]}
            values={withDefaults(definition.sections[section], values)}
            locale={locale}
          />
        </section>
      ))}

      <div className="form-signatures form-signatures-auto">
        {definition.signatures.map((signature) => {
          const done = signature.step ? stepWho[signature.step] : null;
          return (
            <div key={`${signature.label.en}-${signature.step ?? "hand"}`}>
              {label(signature.label, locale)}
              <SignatureImage image={done?.image ?? null} />
              <span className="form-sign-who" style={{ borderTop: 0, marginTop: "1mm" }}>
                {done ? (
                  <>
                    {copy.signedBy}: {done.who} · <bdi dir="ltr">{done.at}</bdi>
                  </>
                ) : (
                  " "
                )}
              </span>
              <span>&nbsp;</span>
            </div>
          );
        })}
      </div>

      {definition.distribution.length > 0 ? (
        <div className="form-distribution">
          <strong>{copy.distribution} :</strong>
          <Choices
            options={definition.distribution.map((party) => ({
              value: party,
              label: {
                en: siteFormsCopy.en.parties[party as keyof typeof siteFormsCopy.en.parties] ?? party,
                ar: siteFormsCopy.ar.parties[party as keyof typeof siteFormsCopy.ar.parties] ?? party,
              },
            }))}
            chosen={[]}
            locale={locale}
          />
        </div>
      ) : null}

      <FormLetterheadFooter party={consultant ?? letterhead?.contractor} locale={locale} />
    </article>
  );
}
