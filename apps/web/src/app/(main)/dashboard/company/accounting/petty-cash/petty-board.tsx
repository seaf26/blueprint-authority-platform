"use client";

import { useCallback, useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import { PageSection } from "@/components/app/page-frame";
import { StatusBadge } from "@/components/app/status-badge";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import {
  ACCOUNTING_TIME_ZONE,
  type CostAccount,
  day,
  egp,
  minorFrom,
  type PettyCash,
  type PettyFloat,
  type PettyMove,
} from "@/lib/company/accounting";
import { accountingCopy, put } from "@/lib/i18n/accounting-copy";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { oneLanguage } from "@/lib/i18n/one-language.mjs";
import { OUTBOX_UPDATED, outboxStore } from "@/lib/offline/client";

import { SiteOutboxList } from "../../../site/site-outbox";
import {
  AccountOptions,
  box,
  DateInput,
  Fact,
  Facts,
  Field,
  FormButtons,
  Money,
  MoneyInput,
  type Note,
  NoteLine,
  PaperInput,
  PaperLinks,
  ReasonStep,
  TextInput,
  tall,
  useAccountingSend,
} from "../accounting-parts";

type Kind = PettyMove["kind"];

/** Today on this device, for a receipt written with no signal days after the page was opened. */
const todayHere = (known: string) => {
  const now = new Intl.DateTimeFormat("en-CA", { timeZone: ACCOUNTING_TIME_ZONE }).format(new Date());
  return now > known ? now : known;
};

function MoveForm({
  locale,
  float,
  kind,
  today,
  onDone,
}: {
  locale: DashboardLocale;
  float: PettyFloat;
  kind: Kind;
  today: string;
  onDone: (note: Note) => void;
}) {
  const { copy, busy, note, setNote, send, addPaper, refresh } = useAccountingSend(locale);
  const words = copy.petty;
  const [id] = useState(() => crypto.randomUUID());
  const [on, setOn] = useState(() => todayHere(today));
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const receipt = kind === "receipt";
  const label = receipt
    ? words.addReceipt
    : kind === "count"
      ? words.count
      : kind === "return"
        ? words.returnMoney
        : float.isHolder
          ? words.askMoney
          : words.giveMoney;

  async function submit() {
    const amountMinor = minorFrom(amount);
    if (amountMinor === null || (amountMinor === 0 && kind !== "count")) {
      return setNote({ tone: "bad", text: copy.checkAmount });
    }
    const path = `/petty-cash/${float.id}/moves`;
    const body = {
      id,
      kind,
      on,
      amountMinor,
      description: description.trim() || null,
      reference: reference.trim() || null,
      savedOnSiteAt: null,
    };
    const sent = await send(path, "POST", body, {
      more: true,
      // Only a receipt and a request are kept: a count is compared with the balance at that moment.
      keep:
        float.isHolder && kind !== "count"
          ? () => ({
              kind: receipt ? "petty-receipt" : "petty-request",
              contractId: float.placeId,
              label: [description.trim(), `${egp(amountMinor, locale)} ${copy.amountUnit}`].filter(Boolean).join(" · "),
              steps: [
                { url: `/api/company/accounting${path}`, json: { ...body, savedOnSiteAt: new Date().toISOString() } },
                ...(file
                  ? [
                      {
                        url: `/api/company/accounting/papers/petty/${id}`,
                        form: [["file", { blob: file, filename: file.name }]] as [
                          string,
                          { blob: Blob; filename: string },
                        ][],
                      },
                    ]
                  : []),
              ],
            })
          : undefined,
    });
    if (sent.status === "kept") return onDone({ tone: "good", text: copy.keptOnPhone });
    if (sent.status !== "saved") return;
    const added = !file || (await addPaper("petty", id, file, { more: true }));
    refresh();
    onDone(added ? { tone: "good", text: copy.saved } : { tone: "bad", text: copy.paperFailed });
  }

  return (
    <form
      className="flex flex-col gap-4 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <h3 className="font-semibold">{label}</h3>
      {kind === "count" ? <p className="text-muted-foreground text-sm">{words.countHelp}</p> : null}
      <div className="grid gap-3 md:grid-cols-2">
        {receipt ? (
          <Field label={words.bought}>
            <TextInput value={description} max={200} required onChange={setDescription} />
          </Field>
        ) : null}
        <Field label={kind === "count" ? words.counted : copy.amount}>
          <MoneyInput copy={copy} value={amount} required onChange={setAmount} />
        </Field>
        <Field label={copy.date}>
          <DateInput value={on} max={todayHere(today)} onChange={setOn} />
        </Field>
        {receipt ? (
          <Field label={copy.paper}>
            <PaperInput onChange={setFile} />
          </Field>
        ) : kind === "count" ? null : (
          <Field label={copy.reference} help={copy.optional}>
            <TextInput value={reference} max={80} onChange={setReference} />
          </Field>
        )}
      </div>
      <NoteLine note={note} />
      <FormButtons copy={copy} busy={busy} onCancel={() => onDone(null)} />
    </form>
  );
}

function Decide({
  locale,
  move,
  accounts,
  today,
}: {
  locale: DashboardLocale;
  move: PettyMove;
  accounts: CostAccount[];
  today: string;
}) {
  const { copy, busy, note, setNote, send } = useAccountingSend(locale);
  const words = copy.petty;
  const receipt = move.kind === "receipt";
  const [accountId, setAccountId] = useState(
    accounts.find((account) => account.costLine === "site")?.id ?? accounts[0]?.id ?? "",
  );
  const [on, setOn] = useState(today);
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");
  const noPhoto = receipt && move.files.length === 0;

  const decide = (step: "approve" | "refuse", why: string | null) =>
    send(`/petty-moves/${move.id}/${step}`, "POST", {
      recordVersion: move.recordVersion,
      accountId: step === "approve" && receipt ? accountId : null,
      on: step === "approve" && !receipt ? on : null,
      reference: step === "approve" && !receipt ? reference.trim() || null : null,
      reason: why,
    });

  return (
    <div className="mt-3 flex flex-col gap-3">
      <div className="grid gap-3 md:grid-cols-2">
        {receipt ? (
          <Field label={words.account}>
            <select className={box} value={accountId} onChange={(event) => setAccountId(event.target.value)}>
              <AccountOptions accounts={accounts} locale={locale} />
            </select>
          </Field>
        ) : (
          <>
            <Field label={words.givenOn}>
              <DateInput value={on} max={today} onChange={setOn} />
            </Field>
            <Field label={copy.reference} help={copy.optional}>
              <TextInput value={reference} max={80} dir="ltr" onChange={setReference} />
            </Field>
          </>
        )}
        {noPhoto ? (
          <Field label={words.noPhotoReason}>
            <TextInput value={reason} max={300} onChange={setReason} />
          </Field>
        ) : null}
      </div>
      <NoteLine note={note} />
      <div className="flex flex-wrap gap-2">
        <Button
          className={tall}
          disabled={busy}
          onClick={() => {
            if (noPhoto && !reason.trim()) return setNote({ tone: "bad", text: copy.errors.REASON_NEEDED });
            void decide("approve", noPhoto ? reason.trim() : null);
          }}
        >
          {busy ? copy.saving : receipt ? copy.approve : words.giveMoney}
        </Button>
        <ReasonStep
          copy={copy}
          busy={busy}
          label={copy.refuse}
          field={words.refuseReason}
          onSend={(why) => void decide("refuse", why)}
        />
      </div>
    </div>
  );
}

function Move({
  locale,
  move,
  accounts,
  today,
}: {
  locale: DashboardLocale;
  move: PettyMove;
  accounts: CostAccount[];
  today: string;
}) {
  const { copy, note, addPaper } = useAccountingSend(locale);
  const words = copy.petty;
  const asked = move.kind === "top-up" && move.state !== "done";
  const gap = move.expectedMinor === null ? null : move.amountMinor - move.expectedMinor;
  return (
    <li className="py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="font-medium">
            {asked ? words.asked : words.kinds[move.kind]}
            {move.description ? (
              <>
                {": "}
                <bdi>{move.description}</bdi>
              </>
            ) : null}
          </p>
          <p className="text-muted-foreground text-xs">
            {day(move.on, locale)}
            {move.reference ? (
              <>
                {" · "}
                <bdi>{move.reference}</bdi>
              </>
            ) : null}
          </p>
          {gap === null ? null : (
            <p className={gap === 0 ? "text-success" : "text-warning font-medium"}>
              {words.difference}: <Money minor={gap} locale={locale} />
            </p>
          )}
          {move.reason ? (
            <p>
              {copy.reason}: <bdi>{move.reason}</bdi>
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          <Money
            minor={move.amountMinor}
            locale={locale}
            className={move.state === "refused" ? "text-muted-foreground line-through" : "font-semibold"}
          />
          {move.state === "done" && move.kind !== "receipt" ? null : (
            <StatusBadge
              status={move.state === "done" ? "approved" : move.state === "refused" ? "rejected" : "in-review"}
              locale={locale}
            >
              {words.states[move.state]}
            </StatusBadge>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <PaperLinks copy={copy} files={move.files} />
      </div>
      {move.can.addFile && move.files.length === 0 ? (
        <div className="mt-2 max-w-sm">
          <Field label={copy.noPaper}>
            <PaperInput onChange={(file) => file && void addPaper("petty", move.id, file)} />
          </Field>
          <NoteLine note={note} />
        </div>
      ) : null}
      {move.can.decide ? <Decide locale={locale} move={move} accounts={accounts} today={today} /> : null}
    </li>
  );
}

/** Petty cash kept on this phone for one project; `onSent` runs when some of it has left the phone. */
function useKeptOnPhone(placeId: string, onSent: () => void) {
  useEffect(() => {
    let before = 0;
    const look = async () => {
      const kept =
        (await outboxStore()
          ?.all()
          .catch(() => [])) ?? [];
      const now = kept.filter((item) => item.contractId === placeId && item.kind.startsWith("petty-")).length;
      if (now < before) onSent();
      before = now;
    };
    void look();
    window.addEventListener(OUTBOX_UPDATED, look);
    return () => window.removeEventListener(OUTBOX_UPDATED, look);
  }, [placeId, onSent]);
}

function FloatCard({ locale, float, data }: { locale: DashboardLocale; float: PettyFloat; data: PettyCash }) {
  const { copy, busy, note, setNote, send } = useAccountingSend(locale);
  const words = copy.petty;
  const router = useRouter();
  const [open, setOpen] = useState<Kind | null>(null);
  const onSent = useCallback(() => {
    setNote(null);
    router.refresh();
  }, [router, setNote]);
  useKeptOnPhone(float.placeId, onSent);
  const keeps = data.canKeep && !float.isHolder;
  const actions: [Kind, string][] = !float.active
    ? []
    : float.isHolder
      ? [
          ["receipt", words.addReceipt],
          ["top-up", words.askMoney],
          ["count", words.count],
        ]
      : keeps
        ? [
            ["top-up", words.giveMoney],
            ["return", words.returnMoney],
          ]
        : [];
  const idle = float.inHandMinor === 0 && float.moves.every((move) => move.state !== "waiting");
  // What waits comes first, then the newest.
  const moves = [...float.moves].sort((a, b) => Number(b.state === "waiting") - Number(a.state === "waiting"));
  return (
    <PageSection
      title={
        <>
          {oneLanguage(float.placeLabel, locale)}
          <span className="text-muted-foreground block text-sm font-normal">
            {put(words.heldBy, { name: float.holderName })}
          </span>
        </>
      }
      action={float.active ? undefined : <StatusBadge status="pending">{words.closed}</StatusBadge>}
    >
      <div className="flex flex-col gap-5">
        <Facts>
          <Fact label={words.inHand}>
            <Money minor={float.inHandMinor} locale={locale} className="text-lg" />
          </Fact>
          <Fact label={words.given}>
            <Money minor={float.givenMinor} locale={locale} />
          </Fact>
          <Fact label={words.spent}>
            <Money minor={float.spentMinor} locale={locale} />
          </Fact>
          <Fact label={words.waiting}>
            <Money minor={float.waitingMinor} locale={locale} />
          </Fact>
        </Facts>
        {open ? (
          <MoveForm
            key={open}
            locale={locale}
            float={float}
            kind={open}
            today={data.today}
            onDone={(result) => {
              setOpen(null);
              setNote(result);
            }}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            {actions.map(([kind, label], index) => (
              <Button
                key={kind}
                variant={index === 0 ? "default" : "outline"}
                className={tall}
                onClick={() => {
                  setNote(null);
                  setOpen(kind);
                }}
              >
                {label}
              </Button>
            ))}
            {data.canKeep && (float.active ? idle : true) ? (
              <Button
                variant="ghost"
                className={tall}
                disabled={busy}
                onClick={() =>
                  void send(`/petty-cash/${float.id}`, "PUT", {
                    active: !float.active,
                    recordVersion: float.recordVersion,
                  })
                }
              >
                {float.active ? words.closeCash : words.reopen}
              </Button>
            ) : null}
          </div>
        )}
        <NoteLine note={note} />
        <section aria-label={words.records}>
          {moves.length === 0 ? (
            <p className="text-muted-foreground text-sm">{words.noRecords}</p>
          ) : (
            <ul className="divide-y border-t">
              {moves.map((move) => (
                <Move
                  key={`${move.id}-${move.recordVersion}`}
                  locale={locale}
                  move={move}
                  accounts={data.accounts}
                  today={data.today}
                />
              ))}
            </ul>
          )}
        </section>
      </div>
    </PageSection>
  );
}

function OpenForm({ locale, data, onDone }: { locale: DashboardLocale; data: PettyCash; onDone: () => void }) {
  const { copy, busy, note, send } = useAccountingSend(locale);
  const words = copy.petty;
  const choices = data.candidates.flatMap(({ placeId, placeLabel, people }) =>
    people.map((person) => ({ value: `${placeId}/${person.id}`, placeId, person, placeLabel })),
  );
  const [choice, setChoice] = useState(choices[0]?.value ?? "");
  if (choices.length === 0) return <p className="text-muted-foreground text-sm">{words.noPeople}</p>;
  return (
    <form
      className="flex max-w-xl flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const picked = choices.find((one) => one.value === choice);
        if (!picked) return;
        void send("/petty-cash", "POST", { placeId: picked.placeId, holderAccountId: picked.person.id }).then(
          (sent) => sent.status === "saved" && onDone(),
        );
      }}
    >
      <Field label={words.holder}>
        <select className={box} value={choice} onChange={(event) => setChoice(event.target.value)}>
          {choices.map((one) => (
            <option key={one.value} value={one.value}>
              {one.person.name} · {oneLanguage(one.placeLabel, locale)}
            </option>
          ))}
        </select>
      </Field>
      <NoteLine note={note} />
      <FormButtons copy={copy} busy={busy} label={words.open} onCancel={onDone} />
    </form>
  );
}

export function PettyBoard({ locale, data }: { locale: DashboardLocale; data: PettyCash }) {
  const copy = accountingCopy[locale];
  const words = copy.petty;
  const [opening, setOpening] = useState(false);
  const openButton = data.canKeep ? (
    <Button className={tall} variant={data.floats.length > 0 ? "outline" : "default"} onClick={() => setOpening(true)}>
      {words.open}
    </Button>
  ) : null;
  return (
    <>
      <SiteOutboxList locale={locale} timeZone={ACCOUNTING_TIME_ZONE} />
      {opening ? (
        <PageSection title={words.open}>
          <OpenForm locale={locale} data={data} onDone={() => setOpening(false)} />
        </PageSection>
      ) : data.floats.length > 0 && openButton ? (
        <div>{openButton}</div>
      ) : null}
      {data.floats.length === 0 && !opening ? (
        <EmptyState
          title={words.none}
          description={data.canKeep ? words.noneKeep : words.noneOther}
          action={openButton}
        />
      ) : null}
      {data.floats.map((float) => (
        <FloatCard key={float.id} locale={locale} float={float} data={data} />
      ))}
    </>
  );
}
