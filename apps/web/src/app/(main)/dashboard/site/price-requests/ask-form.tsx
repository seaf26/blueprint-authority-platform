"use client";

import { type FormEvent, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { quantityText, requestLabel } from "@/lib/purchasing/material-requests";
import { type PriceRequestBoard, priceRequestsCopy, type RequestToAsk } from "@/lib/purchasing/price-requests";

import { SupplierPicker } from "./supplier-picker";

/** One list to several suppliers (spec 364, part 4). It shows where the answers go before anything is sent. */
export function AskForm({
  locale,
  board,
  request,
  onSend,
  onClose,
}: {
  locale: DashboardLocale;
  board: PriceRequestBoard;
  request: RequestToAsk;
  onSend: (content: Record<string, unknown>) => Promise<string | null>;
  onClose: () => void;
}) {
  const all = priceRequestsCopy[locale];
  const copy = all.form;
  const id = useId();
  // One id for this form: pressing Send again after a lost answer writes to nobody twice.
  const [priceRequestId] = useState(() => crypto.randomUUID());
  const [lineIds, setLineIds] = useState(() => request.lines.map((line) => line.id));
  const [supplierIds, setSupplierIds] = useState<string[]>([]);
  const [answerBy, setAnswerBy] = useState("");
  const [deliverTo, setDeliverTo] = useState(request.place);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const number = (value: number) => quantityText(String(value), locale);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lineIds.length === 0 || supplierIds.length === 0 || !answerBy || !deliverTo.trim()) {
      setProblem(copy.check);
      return;
    }
    if (supplierIds.length > 10) {
      setProblem(copy.tooMany);
      return;
    }
    setBusy(true);
    setProblem(null);
    const failed = await onSend({
      priceRequestId,
      materialRequestId: request.id,
      lineIds,
      supplierIds,
      answerBy,
      deliverTo: deliverTo.trim(),
      message: message.trim() || null,
    });
    setBusy(false);
    setProblem(failed);
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="grid gap-5 rounded-lg border p-4 sm:p-5"
      data-testid="ask-prices-form"
    >
      <h3 className="font-semibold">{interpolate(copy.title, { number: requestLabel(request.number) })}</h3>
      <fieldset className="grid gap-1 border-0 p-0">
        <legend className="mb-1 text-sm font-medium">{copy.materials}</legend>
        {request.lines.map((line) => (
          <label
            key={line.id}
            htmlFor={`${id}-${line.id}`}
            className="hover:bg-muted/50 flex min-h-11 cursor-pointer items-center gap-3 rounded-md p-2 text-sm"
          >
            <Checkbox
              id={`${id}-${line.id}`}
              checked={lineIds.includes(line.id)}
              onCheckedChange={(on) =>
                setLineIds((current) =>
                  on === true ? [...current, line.id] : current.filter((entry) => entry !== line.id),
                )
              }
            />
            <span>
              <bdi dir="auto">{[line.material, line.detail].filter(Boolean).join(" · ")}</bdi>
              {": "}
              {quantityText(line.quantity, locale)} <bdi dir="auto">{line.unit}</bdi>
            </span>
          </label>
        ))}
      </fieldset>

      <fieldset className="grid gap-2 border-0 border-t p-0 pt-4">
        <legend className="float-left mb-1 w-full text-sm font-medium">{copy.suppliers}</legend>
        <SupplierPicker
          locale={locale}
          id={`${id}-supplier`}
          suppliers={board.suppliers}
          chosen={supplierIds}
          onChange={setSupplierIds}
        />
        <p className="text-sm" role="status">
          {interpolate(copy.count, { n: number(supplierIds.length) })}
        </p>
        {supplierIds.length < board.rules.suppliersToAsk ? (
          <p className="text-muted-foreground text-sm">
            {interpolate(board.rules.buyerLimitMinor === null ? copy.ruleNoLimit : copy.rule, {
              n: number(board.rules.suppliersToAsk),
            })}
          </p>
        ) : null}
      </fieldset>

      <div className="grid gap-4 border-t pt-4 sm:grid-cols-2">
        <div className="grid content-start gap-2">
          <Label htmlFor={`${id}-answer`}>{copy.answerBy}</Label>
          <Input
            id={`${id}-answer`}
            type="date"
            min={board.today}
            value={answerBy}
            onChange={(event) => setAnswerBy(event.target.value)}
          />
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor={`${id}-deliver`}>{copy.deliverTo}</Label>
          <Input
            id={`${id}-deliver`}
            dir="auto"
            className="rtl:text-right"
            maxLength={300}
            aria-describedby={`${id}-deliver-hint`}
            value={deliverTo}
            onChange={(event) => setDeliverTo(event.target.value)}
          />
          <p id={`${id}-deliver-hint`} className="text-muted-foreground text-sm">
            {copy.deliverHint}
          </p>
        </div>
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`${id}-message`}>{copy.message}</Label>
          <Textarea
            id={`${id}-message`}
            dir="auto"
            maxLength={1000}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </div>
      </div>
      <div className="text-muted-foreground grid gap-1 text-sm">
        <p>{interpolate(copy.answersTo, { email: `\u2066${board.answersTo}\u2069` })}</p>
        <p>{copy.private}</p>
      </div>
      {problem ? (
        <p role="alert" className="text-destructive text-sm">
          {problem}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? copy.sending : copy.send}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          {all.close}
        </Button>
      </div>
    </form>
  );
}
