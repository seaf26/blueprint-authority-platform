import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { answerText, type EvaluatorAnswers, prequalQuestionsCopy, textOf } from "@/lib/tender/prequal-questions";

import { PrequalSummary } from "./prequal-summary";

/** Every registered contractor's answers to the pre-qualification questions, for the evaluator (spec 345). */
export function PrequalAnswersReview({
  locale,
  data,
  tenderId,
}: {
  locale: DashboardLocale;
  data: EvaluatorAnswers;
  /** Spec 354: when given, the evaluator can ask the AI for a summary of each contractor's answers. */
  tenderId?: string;
}) {
  const copy = prequalQuestionsCopy[locale];
  if (data.questions.length === 0) return null;
  return (
    // Spec 356: the Home "AI helpers" card links here.
    <Card className="scroll-mt-20" id="prequal-answers">
      <CardHeader>
        <CardTitle>{copy.evaluatorTitle}</CardTitle>
        <CardDescription>{copy.evaluatorIntro}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {data.contractors.map((contractor) => (
          <section key={contractor.registrationId} className="flex flex-col gap-2 rounded-md border p-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{contractor.company}</h3>
              {contractor.missingRequired.length ? (
                <Badge variant="outline">
                  {copy.missingCount}: {contractor.missingRequired.length}
                </Badge>
              ) : null}
              {contractor.changedAfterSubmission ? <Badge variant="secondary">{copy.changedAfter}</Badge> : null}
              <span className="text-muted-foreground text-xs">
                {copy.lastSubmitted}:{" "}
                {contractor.lastSubmittedAt ? (
                  <bdi dir="ltr">{contractor.lastSubmittedAt.slice(0, 16).replace("T", " ")} UTC</bdi>
                ) : (
                  copy.notSubmitted
                )}
              </span>
            </div>
            {tenderId && Object.keys(contractor.answers).length > 0 ? (
              <PrequalSummary locale={locale} registrationId={contractor.registrationId} tenderId={tenderId} />
            ) : null}
            {Object.keys(contractor.answers).length === 0 ? (
              <p className="text-muted-foreground text-sm">{copy.noAnswers}</p>
            ) : (
              <dl className="grid gap-x-4 gap-y-2 text-sm md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                {data.questions.map((question) => {
                  const value = contractor.answers[question.key ?? ""];
                  const missing = contractor.missingRequired.includes(question.key ?? "");
                  return (
                    <div key={question.key} className="contents">
                      <dt className="text-muted-foreground">
                        {textOf(question, locale)}
                        {question.required ? " *" : ""}
                      </dt>
                      <dd className={missing ? "text-destructive" : undefined}>
                        {question.type === "table" && Array.isArray(value) ? (
                          <div className="overflow-x-auto">
                            <table className="w-full border text-xs">
                              <thead>
                                <tr>
                                  {(question.columns ?? []).map((column) => (
                                    <th key={column.key} className="border px-1 text-start font-medium">
                                      {textOf(column, locale)}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {value.map((row) => (
                                  <tr key={JSON.stringify(row)}>
                                    {(question.columns ?? []).map((column) => (
                                      <td key={column.key} className="border px-1" dir="auto">
                                        {row[column.key ?? ""] ?? ""}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <bdi dir="auto">{answerText(question, value, copy, locale) || (missing ? "—" : "")}</bdi>
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            )}
          </section>
        ))}
      </CardContent>
    </Card>
  );
}
