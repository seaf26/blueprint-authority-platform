import {
  type ContractLetterhead,
  FormLetterheadFooter,
  letterheadName,
  PartyMark,
} from "@/components/print/letterhead";
import { SignatureImage } from "@/components/site-forms/signature-image";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { PaperBlock, PaperDoc } from "@/lib/site/forms/record-papers";
import { siteFormsCopy } from "@/lib/site/forms/site-forms";

function Block({ block, locale, index }: { block: PaperBlock; locale: DashboardLocale; index: number }) {
  const align = { textAlign: locale === "ar" ? "right" : "left" } as const;
  switch (block.kind) {
    case "fields":
      return (
        <div className="form-fields" style={{ marginTop: "3mm" }}>
          {block.items.map((item) => (
            <div key={item.label.en} className="form-field">
              <span>{item.label[locale]} :</span>
              <span dir={item.ltr ? "ltr" : undefined} style={item.ltr ? align : undefined}>
                {item.value}
              </span>
            </div>
          ))}
        </div>
      );
    case "text":
      return (
        <div className="form-block form-block-start" style={{ marginTop: "3mm" }}>
          <span className="form-block-title">{block.label[locale]} :</span>
          <div className="form-lines" style={{ whiteSpace: "pre-line" }}>
            {block.value}
          </div>
        </div>
      );
    case "choices":
      return (
        <div className="form-field" style={{ marginTop: "3mm" }}>
          <span>{block.label[locale]} :</span>
          <span className="form-choices">
            {block.options.map((option) => (
              <span key={option.label.en} className="form-choice" data-checked={option.checked}>
                {option.label[locale]}
              </span>
            ))}
          </span>
        </div>
      );
    case "table": {
      const blanks = Math.max(0, (block.printRows ?? 0) - block.rows.length);
      return (
        <table>
          {block.label ? <caption className="form-block-title">{block.label[locale]} :</caption> : null}
          <thead>
            <tr>
              {block.columns.map((column) => (
                <th key={column.label.en} className={column.numeric ? "form-num" : undefined}>
                  {column.label[locale]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, rowIndex) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: printed rows in fixed order.
              <tr key={rowIndex}>
                {block.columns.map((column, columnIndex) => (
                  <td key={column.label.en} className={column.numeric ? "form-num" : undefined}>
                    {row[columnIndex] || " "}
                  </td>
                ))}
              </tr>
            ))}
            {Array.from({ length: blanks }, (_, blankIndex) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: blank printed rows.
              <tr key={`blank-${blankIndex}`}>
                {block.columns.map((column) => (
                  <td key={column.label.en}>&nbsp;</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    }
    case "part":
      return (
        <h2 className="form-part-title" data-index={index}>
          {block.title[locale]}
        </h2>
      );
    default:
      return null;
  }
}

/**
 * An existing record (IR, RFI, drawing submittal, NCR, change order, or a log of them) on its AMC A4 layout, with the
 * same letterhead, party lines, signature lines and footer as the site forms.
 */
export function RecordPaper({
  doc,
  letterhead,
  locale,
}: {
  doc: PaperDoc;
  letterhead: ContractLetterhead | null;
  locale: DashboardLocale;
}) {
  const copy = siteFormsCopy[locale];
  const consultant = letterhead?.consultants[0] ?? null;
  const align = { textAlign: locale === "ar" ? "right" : "left" } as const;
  return (
    <article className="form-sheet" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <header className="form-letterhead" dir="ltr">
        <PartyMark party={consultant ?? letterhead?.contractor} locale={locale} align="start" />
        <PartyMark party={letterhead?.owner} locale={locale} align="end" />
      </header>
      <h1>{doc.title[locale]}</h1>
      <p className="form-subtitle">({doc.title[locale === "ar" ? "en" : "ar"]})</p>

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
        {doc.number ? (
          <div className="form-field">
            <span>{copy.formNo} :</span>
            <span dir="ltr" style={align}>
              {doc.number}
            </span>
          </div>
        ) : null}
        <div className="form-field">
          <span>{copy.issued} :</span>
          <span dir="ltr" style={align}>
            {doc.issued}
          </span>
        </div>
      </div>

      {doc.blocks.map((block, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: blocks print in fixed order.
        <Block key={index} block={block} locale={locale} index={index} />
      ))}

      <div className="form-signatures form-signatures-auto">
        {doc.signatures.map((signature) => (
          <div key={signature.label.en}>
            {signature.label[locale]}
            <SignatureImage image={signature.image ?? null} />
            <span className="form-sign-who" style={{ borderTop: 0, marginTop: "1mm" }}>
              {signature.who ? `${copy.signedBy}: ${signature.who} · ` : ""}
              <bdi dir="ltr">{signature.at || " "}</bdi>
            </span>
            <span>&nbsp;</span>
          </div>
        ))}
      </div>

      <FormLetterheadFooter party={consultant ?? letterhead?.contractor} locale={locale} />
    </article>
  );
}
