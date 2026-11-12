import { interpolate } from "@/lib/i18n/dashboard-locale";

type ClarificationResponse = {
  status: string;
  answerText: string;
  reason: string | null;
  answeredAt: string;
};

type ClarificationResponseCopy = {
  officialResponse: string;
  responseAnsweredAt: string;
  responseReason: string;
  responseStatusAnswered: string;
  responseStatusOutOfScope: string;
  responseStatusScopeChangePending: string;
};

export function TenderClarificationResponse({
  answeredAtLabel,
  copy,
  locale,
  response,
}: {
  answeredAtLabel: string;
  copy: ClarificationResponseCopy;
  locale: "en" | "ar";
  response: ClarificationResponse;
}) {
  const statusLabels: Record<string, string> = {
    answered: copy.responseStatusAnswered,
    out_of_scope: copy.responseStatusOutOfScope,
    scope_change_pending: copy.responseStatusScopeChangePending,
  };
  const status = statusLabels[response.status] ?? response.status;

  return (
    <div dir={locale === "ar" ? "rtl" : "ltr"} lang={locale} className="text-muted-foreground space-y-1">
      <p>
        {interpolate(copy.officialResponse, {
          status,
          answer: response.answerText,
        })}
      </p>
      <p className="text-xs">{interpolate(copy.responseAnsweredAt, { date: answeredAtLabel })}</p>
      {response.reason ? (
        <p className="text-xs">{interpolate(copy.responseReason, { reason: response.reason })}</p>
      ) : null}
    </div>
  );
}
