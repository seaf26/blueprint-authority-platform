"use client";

import { useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { BlockerHelp } from "@/components/blocker-help";
import { FileDropInput } from "@/components/file-drop-input";
import { OpeningCountdown } from "@/components/tender/opening-countdown";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import type { OnboardingCopy } from "@/lib/i18n/onboarding-copy";
import { tenderBlockerCopy, tenderOpeningBlocker } from "@/lib/i18n/tender-blocker-copy";
import { csrfToken, formatDate, postJson } from "@/lib/onboarding-client";

import { BoqComparisonCard } from "./boq-comparison";
import { AiPickBadge, PriceReviewCard } from "./price-review";

type MinutesEntry = { bid_id: string; total_minor: number; currency: string; remarks: string | null };
export type OpeningSessionData = {
  tender_id: string;
  project_id: string;
  contract_id: string | null;
  session: { session_id: string; opened_at: string; bid_count: number } | null;
  blockers: string[];
  opens_at?: string | null;
  technical_pass_mark_percentage?: number | null;
  bids: Array<{
    bid_id: string;
    company_id: string;
    company_label: string;
    received_at: string;
    technical_score_percentage: number | null;
    meets_pass_mark?: boolean;
    minutes_entry: MinutesEntry | null;
  }>;
  minutes: {
    minutes_id: string;
    version: number;
    entries: MinutesEntry[];
    notes: string | null;
    attendees: Array<{ account_id: string; label: string; confirmed: boolean }>;
    final: boolean;
  } | null;
  letter_of_award: {
    state: string;
    company_label: string;
    amount_minor: number;
    currency: string;
    reason?: string;
    differs_reason?: string | null;
    response_reason: string | null;
  } | null;
  recommendation?: {
    recommendation_id: string;
    version: number;
    bid_id: string;
    company_label: string;
    reason: string;
    recommended_by: string;
    recommended_at: string;
    responses: Array<{ account_id: string; label: string; agrees: boolean; note: string | null; answered_at: string }>;
    waiting: Array<{ account_id: string; label: string }>;
  } | null;
  viewer: {
    can_open: boolean;
    can_record_minutes: boolean;
    can_confirm_minutes: boolean;
    can_view_prices: boolean;
    can_award: boolean;
    can_recommend?: boolean;
    can_respond_recommendation?: boolean;
  };
};

const fieldClass = "min-h-10 w-full rounded-md border bg-background px-3 py-2 text-sm";

/** Whole-number minor units from a decimal money string with at most two decimals, or null. */
export function toMinorUnits(value: string): number | null {
  const match = /^(\d{1,15})(?:\.(\d{1,2}))?$/.exec(value.trim().replace(/,/g, ""));
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export function formatMoney(minor: number, currency: string, locale: DashboardLocale): string {
  return `${(minor / 100).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

export function OpeningSessionWorkspace({
  locale,
  copy,
  tenderId,
  data,
}: {
  locale: DashboardLocale;
  copy: OnboardingCopy;
  tenderId: string;
  data: OpeningSessionData;
}) {
  const text = copy.tenderAward;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // True once the viewer pressed Open and the server refused: only then are the people who can clear it told.
  const [openRefused, setOpenRefused] = useState(false);
  const why = tenderBlockerCopy[locale].opening;
  const base = `/api/tenders/${tenderId}`;
  const viewer = data.viewer;
  const letterActive = data.letter_of_award !== null && data.letter_of_award.state !== "declined";
  // Spec 361: the newest AI price review's pick, known only to the chair, procurement manager and CEO.
  const [aiPick, setAiPick] = useState<string | null>(null);
  const minutesForm = useRef<HTMLFormElement>(null);
  const [minutesCurrency, setMinutesCurrency] = useState(data.minutes?.entries[0]?.currency ?? "EGP");
  const recommendation = data.recommendation ?? null;
  const rec = text.recommendation;
  // The CEO's pick in the award form: differing from the committee needs its own reason.
  const [awardBid, setAwardBid] = useState("");
  const [disagreeing, setDisagreeing] = useState(false);
  const differs = recommendation !== null && awardBid !== "" && awardBid !== recommendation.bid_id;
  const recommendLabel = recommendation ? rec.change : rec.submit;

  // Spec 358 part 3: totals worked out from the sealed priced BOQs go into the minutes form; the chair still records.
  function fillTotals(totals: Record<string, number>, currency: string) {
    const form = minutesForm.current;
    if (!form) return;
    const set = (name: string, value: string) => {
      const field = form.elements.namedItem(name);
      if (field instanceof HTMLInputElement) field.value = value;
    };
    set("currency", currency);
    setMinutesCurrency(currency);
    for (const [bidId, minor] of Object.entries(totals)) set(`total-${bidId}`, (minor / 100).toFixed(2));
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function failure(result: Exclude<Awaited<ReturnType<typeof postJson>>, { ok: true }>): string {
    if (result === "csrf-missing") return copy.common.csrfMissing;
    if (result.httpStatus === 401) return copy.common.sessionExpired;
    switch (result.code) {
      case "OPENING_BLOCKED":
        return why.refused;
      case "MINUTES_NOT_FINAL":
        return text.award.needFinal;
      case "ALREADY_AWARDED":
        return text.award.already;
      case "INVALID_BID":
        return text.award.invalidBid;
      case "BID_BELOW_PASS_MARK":
        return text.award.belowPassMark;
      case "BID_NOT_ASSESSED":
        return text.award.notAssessed;
      case "INVALID_MINUTES":
        return text.minutes.invalid;
      case "MINUTES_SUPERSEDED":
        return text.minutes.superseded;
      case "AWARD_ISSUED":
        return text.minutes.locked;
      case "DIFFERS_REASON_REQUIRED":
        return rec.differsRequired;
      case "RECOMMENDATION_SUPERSEDED":
        return rec.superseded;
      case "ALREADY_ANSWERED":
        return rec.alreadyAnswered;
      default:
        return result.httpStatus === 403
          ? copy.common.denied
          : result.httpStatus === 422
            ? copy.common.invalid
            : copy.common.failed;
    }
  }

  async function run(path: string, body: Record<string, unknown> | undefined, success: string, after?: () => void) {
    if (pending) return;
    setPending(true);
    setMessage(null);
    const result = await postJson(path, body);
    setPending(false);
    if (typeof result !== "string" && result.ok) {
      setMessage({ ok: true, text: success });
      after?.();
      router.refresh();
    } else {
      setMessage({ ok: false, text: failure(result as never) });
      if (typeof result !== "string" && result.code === "OPENING_BLOCKED") {
        // Fresh blockers come with the refreshed page data.
        setOpenRefused(true);
        router.refresh();
      }
    }
  }

  function recordMinutes(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const currency = String(form.get("currency") ?? "")
      .trim()
      .toUpperCase();
    const entries: MinutesEntry[] = [];
    for (const bid of data.bids) {
      const total = toMinorUnits(String(form.get(`total-${bid.bid_id}`) ?? ""));
      if (total === null || !/^[A-Z]{3}$/.test(currency)) return setMessage({ ok: false, text: text.minutes.invalid });
      const remarks = String(form.get(`remarks-${bid.bid_id}`) ?? "").trim();
      entries.push({ bid_id: bid.bid_id, total_minor: total, currency, remarks: remarks === "" ? null : remarks });
    }
    const notes = String(form.get("notes") ?? "").trim();
    void run(`${base}/opening-session/minutes`, { entries, notes: notes === "" ? null : notes }, text.minutes.recorded);
  }

  async function createContract(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const file = form.get("terms_file");
    if (!(file instanceof File) || file.size === 0) return setMessage({ ok: false, text: copy.common.invalid });
    if (file.size > 25 * 1024 * 1024) return setMessage({ ok: false, text: text.contract.fileTooLarge });
    const percent = Number(String(form.get("retention")));
    const outgoing = new FormData();
    outgoing.set("terms_file", file, file.name);
    outgoing.set("retention_basis_points", String(Math.round(percent * 100)));
    outgoing.set("payment_period_days", String(form.get("payment") ?? ""));
    outgoing.set("completion_date", String(form.get("completion") ?? ""));
    const csrf = csrfToken();
    if (!csrf) return setMessage({ ok: false, text: copy.common.csrfMissing });
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch(`${base}/contract-draft`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-CSRF-Token": csrf },
        body: outgoing,
      });
      const result = (await response.json().catch(() => ({}))) as { data?: { contract_id?: string }; code?: string };
      if (response.ok && result.data?.contract_id) {
        router.push(`/dashboard/projects/${data.project_id}/contracts/${result.data.contract_id}/draft`);
        return;
      }
      setMessage({
        ok: false,
        text:
          result.code === "LOA_NOT_ACCEPTED"
            ? text.contract.loaNotAccepted
            : response.status === 403
              ? copy.common.denied
              : response.status === 422
                ? copy.common.invalid
                : copy.common.failed,
      });
    } catch {
      setMessage({ ok: false, text: copy.common.failed });
    } finally {
      setPending(false);
    }
  }

  function award(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body: Record<string, unknown> = {
      bid_id: String(form.get("bid") ?? ""),
      reason: String(form.get("reason") ?? "").trim(),
    };
    if (differs) body.differs_reason = String(form.get("differs_reason") ?? "").trim();
    void run(`${base}/letter-of-award`, body, text.award.done);
  }

  function recommend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(
      `${base}/opening-session/recommendation`,
      { bid_id: String(form.get("bid") ?? ""), reason: String(form.get("reason") ?? "").trim() },
      rec.saved,
    );
  }

  function answer(agrees: boolean, note: string) {
    if (!recommendation) return;
    if (!agrees && note.trim() === "") return setMessage({ ok: false, text: rec.noteRequired });
    void run(
      `${base}/opening-session/recommendation/${recommendation.recommendation_id}/answer`,
      { agrees, note: note.trim() === "" ? null : note.trim() },
      rec.answered,
      () => setDisagreeing(false),
    );
  }

  return (
    <div className="grid gap-6">
      {message ? (
        <p className="rounded-md border px-3 py-2 text-sm" role={message.ok ? "status" : "alert"} aria-live="polite">
          {message.text}
        </p>
      ) : null}

      {data.session === null ? (
        <Card>
          <CardHeader>
            <CardTitle>{text.session.notOpened}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            {data.opens_at ? <OpeningCountdown locale={locale} opensAt={data.opens_at} /> : null}
            <BlockerHelp
              projectId={data.project_id}
              blockers={data.blockers
                .filter((code) => code !== "already-opened")
                .map((code) =>
                  tenderOpeningBlocker(code, {
                    locale,
                    tenderId,
                    fallback: text.session.blockers[code as keyof typeof text.session.blockers],
                  }),
                )}
              notify={openRefused}
              title={why.title}
              intro={why.intro}
            />
            {viewer.can_open ? (
              <div>
                <Button
                  type="button"
                  disabled={pending}
                  onClick={() => run(`${base}/opening-session`, undefined, text.session.opened)}
                >
                  {pending ? text.session.opening : text.session.open}
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{text.bids.title}</CardTitle>
              <CardDescription>
                {text.session.openedAt}: {formatDate(data.session.opened_at, locale)}
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="py-2 pe-4 text-start font-medium">{text.bids.company}</th>
                    <th className="py-2 pe-4 text-start font-medium">{text.bids.received}</th>
                    <th className="py-2 pe-4 text-start font-medium">{text.bids.technical}</th>
                    <th className="py-2 pe-4 text-start font-medium">{text.bids.total}</th>
                    <th className="py-2 text-start font-medium">{text.bids.offer}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.bids.map((bid) => (
                    <tr key={bid.bid_id} className="border-b align-top">
                      <td className="py-3 pe-4 font-medium">
                        {bid.company_label}
                        {aiPick === bid.bid_id ? <AiPickBadge locale={locale} /> : null}
                      </td>
                      <td className="py-3 pe-4">{formatDate(bid.received_at, locale)}</td>
                      <td className="py-3 pe-4">
                        {bid.technical_score_percentage === null
                          ? copy.common.none
                          : `${bid.technical_score_percentage}%`}
                        {bid.meets_pass_mark === false ? (
                          <span className="text-destructive ms-2 text-xs">{text.award.belowPassMarkBadge}</span>
                        ) : null}
                      </td>
                      <td className="py-3 pe-4">
                        {bid.minutes_entry
                          ? formatMoney(bid.minutes_entry.total_minor, bid.minutes_entry.currency, locale)
                          : copy.common.none}
                      </td>
                      <td className="py-3">
                        {viewer.can_view_prices ? (
                          <Button asChild variant="outline" size="sm">
                            <a href={`${base}/opening-session/bids/${bid.bid_id}/financial-offer`}>
                              {text.bids.download}
                            </a>
                          </Button>
                        ) : (
                          copy.common.none
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <BoqComparisonCard
            tenderId={tenderId}
            locale={locale}
            canFill={viewer.can_record_minutes}
            onFill={fillTotals}
          />

          <PriceReviewCard tenderId={tenderId} locale={locale} onPick={setAiPick} />

          <Card>
            <CardHeader>
              <CardTitle>{text.minutes.title}</CardTitle>
              <p className="text-muted-foreground text-sm leading-6">{text.minutes.about}</p>
              {data.minutes ? (
                <CardDescription>
                  {interpolate(text.minutes.version, { version: data.minutes.version })} —{" "}
                  {data.minutes.final ? text.minutes.final : text.minutes.notFinal}
                </CardDescription>
              ) : (
                <CardDescription>{text.minutes.none}</CardDescription>
              )}
            </CardHeader>
            <CardContent className="grid gap-4">
              {data.minutes ? (
                <div className="grid gap-2 text-sm">
                  {data.minutes.notes ? <p>{data.minutes.notes}</p> : null}
                  <p className="font-medium">{text.minutes.attendees}</p>
                  <ul className="grid gap-1">
                    {data.minutes.attendees.map((attendee) => (
                      <li key={attendee.account_id}>
                        {attendee.label} — {attendee.confirmed ? text.minutes.confirmed : text.minutes.pending}
                      </li>
                    ))}
                  </ul>
                  {viewer.can_confirm_minutes ? (
                    <div>
                      <Button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          run(
                            `${base}/opening-session/minutes/${data.minutes?.minutes_id}/confirm`,
                            undefined,
                            text.minutes.confirmedNow,
                          )
                        }
                      >
                        {text.minutes.confirm}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {viewer.can_record_minutes ? (
                <form ref={minutesForm} onSubmit={recordMinutes} className="grid gap-4 rounded-md border p-4">
                  <p className="font-medium text-sm">{text.minutes.recordTitle}</p>
                  <p className="text-muted-foreground text-xs">{text.minutes.recordHelp}</p>
                  <label className="grid max-w-40 gap-1.5 text-sm">
                    {text.minutes.currency}
                    <input
                      name="currency"
                      value={minutesCurrency}
                      onChange={(event) => setMinutesCurrency(event.target.value.toUpperCase())}
                      maxLength={3}
                      dir="ltr"
                      className={fieldClass}
                      required
                    />
                  </label>
                  {data.bids.map((bid) => {
                    const entry = data.minutes?.entries.find((item) => item.bid_id === bid.bid_id);
                    return (
                      <div key={bid.bid_id} className="grid gap-3 sm:grid-cols-3">
                        <p className="self-end pb-2 font-medium text-sm">{bid.company_label}</p>
                        <label className="grid gap-1.5 text-sm">
                          {interpolate(text.minutes.total, { currency: minutesCurrency })}
                          <input
                            name={`total-${bid.bid_id}`}
                            defaultValue={entry ? (entry.total_minor / 100).toFixed(2) : ""}
                            inputMode="decimal"
                            dir="ltr"
                            className={fieldClass}
                            required
                          />
                        </label>
                        <label className="grid gap-1.5 text-sm">
                          {text.minutes.remarks}
                          <input
                            name={`remarks-${bid.bid_id}`}
                            defaultValue={entry?.remarks ?? ""}
                            maxLength={500}
                            className={fieldClass}
                          />
                        </label>
                      </div>
                    );
                  })}
                  <label className="grid gap-1.5 text-sm">
                    {text.minutes.notes}
                    <textarea
                      name="notes"
                      defaultValue={data.minutes?.notes ?? ""}
                      maxLength={5000}
                      className={`${fieldClass} min-h-20`}
                    />
                  </label>
                  <div>
                    <Button type="submit" disabled={pending}>
                      {pending ? copy.common.saving : text.minutes.record}
                    </Button>
                  </div>
                </form>
              ) : null}
            </CardContent>
          </Card>

          {data.minutes?.final && (recommendation || viewer.can_recommend || viewer.can_award) ? (
            <Card>
              <CardHeader>
                <CardTitle>{rec.title}</CardTitle>
                <CardDescription>{rec.description}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 text-sm">
                {recommendation ? (
                  <div className="grid gap-3 rounded-md border p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full border border-foreground px-2.5 py-0.5 text-xs font-medium">
                        {rec.badge}
                      </span>
                      <p className="font-semibold">{recommendation.company_label}</p>
                    </div>
                    <p>{recommendation.reason}</p>
                    <p className="text-muted-foreground text-xs">
                      {interpolate(rec.by, { name: recommendation.recommended_by, version: recommendation.version })}
                    </p>
                    <div className="grid gap-1.5">
                      <p className="font-medium">{rec.membersTitle}</p>
                      {recommendation.responses.length === 0 && recommendation.waiting.length === 0 ? (
                        <p className="text-muted-foreground">{rec.noMembers}</p>
                      ) : null}
                      <ul className="grid gap-1.5">
                        {recommendation.responses.map((response) => (
                          <li key={response.account_id}>
                            <span className="font-medium">{response.label}</span> —{" "}
                            {response.agrees ? rec.agrees : rec.disagrees}
                            {response.note ? <span className="text-muted-foreground"> · {response.note}</span> : null}
                          </li>
                        ))}
                        {recommendation.waiting.map((person) => (
                          <li key={person.account_id} className="text-muted-foreground">
                            {person.label} — {rec.waiting}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : (
                  <p className="text-muted-foreground">{viewer.can_recommend ? rec.noneChair : rec.none}</p>
                )}

                {viewer.can_respond_recommendation && recommendation ? (
                  <form
                    className="grid gap-3 rounded-md border p-4"
                    onSubmit={(event) => {
                      event.preventDefault();
                      answer(false, String(new FormData(event.currentTarget).get("note") ?? ""));
                    }}
                  >
                    <p className="font-medium">{rec.yourView}</p>
                    {disagreeing ? (
                      <>
                        <label className="grid gap-1.5">
                          {rec.noteLabel}
                          <textarea name="note" required maxLength={2000} className={`${fieldClass} min-h-20`} />
                        </label>
                        <div className="flex flex-wrap gap-2">
                          <Button type="submit" variant="outline" disabled={pending}>
                            {rec.sendDisagree}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            disabled={pending}
                            onClick={() => setDisagreeing(false)}
                          >
                            {rec.cancel}
                          </Button>
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" disabled={pending} onClick={() => answer(true, "")}>
                          {rec.agree}
                        </Button>
                        <Button type="button" variant="outline" disabled={pending} onClick={() => setDisagreeing(true)}>
                          {rec.disagree}
                        </Button>
                      </div>
                    )}
                  </form>
                ) : null}

                {viewer.can_recommend ? (
                  <form onSubmit={recommend} className="grid gap-3 rounded-md border p-4">
                    <p className="font-medium">{recommendation ? rec.changeTitle : rec.formTitle}</p>
                    <label className="grid gap-1.5">
                      {rec.bid}
                      <select name="bid" required defaultValue={recommendation?.bid_id ?? ""} className={fieldClass}>
                        <option value="" disabled />
                        {data.bids.map((bid) => (
                          <option key={bid.bid_id} value={bid.bid_id}>
                            {bid.company_label}
                            {bid.minutes_entry
                              ? ` — ${formatMoney(bid.minutes_entry.total_minor, bid.minutes_entry.currency, locale)}`
                              : ""}
                            {bid.technical_score_percentage === null ? "" : ` — ${bid.technical_score_percentage}%`}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="grid gap-1.5">
                      {rec.reason}
                      <textarea
                        name="reason"
                        required
                        minLength={3}
                        maxLength={2000}
                        className={`${fieldClass} min-h-24`}
                      />
                    </label>
                    {recommendation ? <p className="text-muted-foreground text-xs">{rec.changeNote}</p> : null}
                    <div>
                      <Button type="submit" disabled={pending}>
                        {pending ? copy.common.saving : recommendLabel}
                      </Button>
                    </div>
                  </form>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {data.letter_of_award ? (
            <Card>
              <CardHeader>
                <CardTitle>{text.letter.title}</CardTitle>
                <CardDescription>
                  {data.letter_of_award.company_label} —{" "}
                  {formatMoney(data.letter_of_award.amount_minor, data.letter_of_award.currency, locale)} —{" "}
                  {text.letter.statuses[data.letter_of_award.state as keyof typeof text.letter.statuses] ??
                    data.letter_of_award.state}
                </CardDescription>
              </CardHeader>
              {data.letter_of_award.reason ? (
                <CardContent className="text-sm">
                  <p className="font-medium">{text.letter.reasonLabel}</p>
                  <p>{data.letter_of_award.reason}</p>
                  {data.letter_of_award.differs_reason ? (
                    <>
                      <p className="mt-2 font-medium">{rec.differsLabel}</p>
                      <p>{data.letter_of_award.differs_reason}</p>
                    </>
                  ) : null}
                  {data.letter_of_award.response_reason ? (
                    <>
                      <p className="mt-2 font-medium">{text.letter.declineReason}</p>
                      <p>{data.letter_of_award.response_reason}</p>
                    </>
                  ) : null}
                </CardContent>
              ) : null}
            </Card>
          ) : null}

          {data.letter_of_award?.state === "accepted" ? (
            <Card id="start-contract" className="scroll-mt-20">
              <CardHeader>
                <CardTitle>{text.contract.title}</CardTitle>
                <CardDescription>{text.contract.description}</CardDescription>
              </CardHeader>
              <CardContent>
                {data.contract_id ? (
                  <Button asChild>
                    <Link href={`/dashboard/projects/${data.project_id}/contracts/${data.contract_id}/draft`}>
                      {text.contract.open}
                    </Link>
                  </Button>
                ) : (
                  <form onSubmit={createContract} className="grid gap-4 sm:grid-cols-2">
                    <label className="grid gap-1.5 text-sm sm:col-span-2">
                      {text.contract.file}
                      <FileDropInput name="terms_file" type="file" required />
                    </label>
                    <label className="grid gap-1.5 text-sm">
                      {text.contract.retention}
                      <input
                        name="retention"
                        defaultValue="5"
                        inputMode="decimal"
                        dir="ltr"
                        required
                        className={fieldClass}
                      />
                    </label>
                    <label className="grid gap-1.5 text-sm">
                      {text.contract.payment}
                      <input
                        name="payment"
                        defaultValue="30"
                        inputMode="numeric"
                        dir="ltr"
                        required
                        className={fieldClass}
                      />
                    </label>
                    <label className="grid gap-1.5 text-sm">
                      {text.contract.completion}
                      <input name="completion" type="date" dir="ltr" required className={fieldClass} />
                    </label>
                    <div className="self-end">
                      <Button type="submit" disabled={pending}>
                        {pending ? copy.common.saving : text.contract.submit}
                      </Button>
                    </div>
                  </form>
                )}
              </CardContent>
            </Card>
          ) : null}

          {viewer.can_award && !letterActive ? (
            <Card>
              <CardHeader>
                <CardTitle>{text.award.title}</CardTitle>
                <CardDescription>{text.award.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={award} className="grid gap-4">
                  {data.technical_pass_mark_percentage != null ? (
                    <p className="text-muted-foreground text-sm">
                      {text.award.passMarkNote.replace("{mark}", String(data.technical_pass_mark_percentage))}
                    </p>
                  ) : null}
                  <label className="grid gap-1.5 text-sm">
                    {text.award.bid}
                    <select
                      name="bid"
                      required
                      value={awardBid}
                      onChange={(event) => setAwardBid(event.target.value)}
                      className={fieldClass}
                    >
                      <option value="" disabled />
                      {data.bids.map((bid) => (
                        <option
                          key={bid.bid_id}
                          value={bid.bid_id}
                          disabled={bid.technical_score_percentage === null || bid.meets_pass_mark === false}
                        >
                          {recommendation?.bid_id === bid.bid_id ? `${rec.badge}: ` : ""}
                          {bid.company_label}
                          {bid.minutes_entry
                            ? ` — ${formatMoney(bid.minutes_entry.total_minor, bid.minutes_entry.currency, locale)}`
                            : ""}
                          {bid.technical_score_percentage === null
                            ? ` (${text.award.notAssessedOption})`
                            : bid.meets_pass_mark === false
                              ? ` (${text.award.belowPassMarkBadge})`
                              : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="text-muted-foreground text-xs">{recommendation ? rec.awardHint : rec.awardHintNone}</p>
                  <label className="grid gap-1.5 text-sm">
                    {text.award.reason}
                    <textarea
                      name="reason"
                      required
                      minLength={3}
                      maxLength={2000}
                      className={`${fieldClass} min-h-24`}
                    />
                  </label>
                  {differs ? (
                    <label className="grid gap-1.5 text-sm">
                      {interpolate(rec.differsField, { company: recommendation?.company_label ?? "" })}
                      <textarea
                        name="differs_reason"
                        required
                        minLength={3}
                        maxLength={2000}
                        className={`${fieldClass} min-h-20`}
                      />
                    </label>
                  ) : null}
                  <div>
                    <Button type="submit" disabled={pending}>
                      {pending ? copy.common.saving : text.award.submit}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
