import { tenderSummaryCopy } from "@/lib/i18n/tender-summary-copy";

export type TenderSummaryData = {
  ownerCompany: string;
  boqTitle: string | null;
  workParts: string[];
  conditions: string | null;
  bidBondRequired: boolean;
  bidBondText: string | null;
  questions: { en: string; ar: string }[];
};

export function TenderSummary({ summary, locale }: { summary: TenderSummaryData; locale: "en" | "ar" }) {
  const copy = tenderSummaryCopy[locale];
  return (
    <section className="grid gap-4 rounded-lg border p-4 text-sm">
      <h3 className="font-medium">{copy.title}</h3>
      <div>
        <h4 className="text-muted-foreground">{copy.owner}</h4>
        <p dir="auto">{summary.ownerCompany}</p>
      </div>
      {summary.workParts.length > 0 ? (
        <div>
          <h4 className="text-muted-foreground">{copy.works}</h4>
          <ul className="list-inside list-disc">
            {summary.workParts.map((part) => (
              <li key={part} dir="auto">
                {part}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {summary.conditions ? (
        <div>
          <h4 className="text-muted-foreground">{copy.conditions}</h4>
          <p className="whitespace-pre-line" dir="auto">
            {summary.conditions}
          </p>
        </div>
      ) : null}
      <div>
        <h4 className="text-muted-foreground">{copy.bond}</h4>
        <p dir="auto">{summary.bidBondRequired ? (summary.bidBondText ?? copy.bondRequired) : copy.bondNotRequired}</p>
      </div>
      {summary.questions.length > 0 ? (
        <div>
          <h4 className="text-muted-foreground">{copy.questions}</h4>
          <ol className="list-inside list-decimal">
            {summary.questions.map((question) => (
              <li key={question.en} dir="auto">
                {question[locale]}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      <p className="text-muted-foreground">{copy.later}</p>
    </section>
  );
}
