"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { TenderAccessWords } from "@/lib/i18n/tender-access-copy";

import { isOutsideInvitee, type OutsideInvitee } from "./outside-invitees";

/** Rows of email + company name for contractors not on the platform, plus the invitation message (spec 360 part 2). */
export function OutsideInviteeRows({
  rows,
  message,
  onChange,
  words,
  idPrefix,
}: {
  rows: OutsideInvitee[];
  message: string;
  onChange: (rows: OutsideInvitee[], message: string) => void;
  words: TenderAccessWords;
  idPrefix: string;
}) {
  const set = (index: number, patch: Partial<OutsideInvitee>) =>
    onChange(
      rows.map((row, at) => (at === index ? { ...row, ...patch } : row)),
      message,
    );
  return (
    <div className="grid gap-3 rounded-md border border-dashed p-3">
      <div className="grid gap-1">
        <p className="font-medium text-sm">{words.outsideTitle}</p>
        <p className="text-muted-foreground text-xs">{words.outsideHelp}</p>
      </div>
      {rows.map((row, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: rows have no id and are only added or removed by the person typing.
        <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Input
            aria-label={words.outsideCompany}
            placeholder={words.outsideCompany}
            value={row.companyName}
            onChange={(event) => set(index, { companyName: event.target.value })}
          />
          <Input
            aria-label={words.outsideEmail}
            placeholder={words.outsideEmail}
            type="email"
            dir="ltr"
            value={row.email}
            onChange={(event) => set(index, { email: event.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            onClick={() =>
              onChange(
                rows.filter((_, at) => at !== index),
                message,
              )
            }
          >
            {words.outsideRemove}
          </Button>
        </div>
      ))}
      <div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange([...rows, { email: "", companyName: "" }], message)}
        >
          + {words.outsideAdd}
        </Button>
      </div>
      {rows.length > 0 ? (
        <div className="grid gap-1">
          <label className="font-medium text-sm" htmlFor={`${idPrefix}-message`}>
            {words.messageLabel}
          </label>
          <Textarea
            id={`${idPrefix}-message`}
            maxLength={2000}
            rows={3}
            placeholder={words.messagePlaceholder}
            value={message}
            onChange={(event) => onChange(rows, event.target.value)}
          />
        </div>
      ) : null}
    </div>
  );
}

/** Rows ready to send, or null when a row is half filled or wrong. Empty rows are dropped. */
export function readyInvitees(rows: OutsideInvitee[]): OutsideInvitee[] | null {
  const filled = rows
    .map((row) => ({ email: row.email.trim(), companyName: row.companyName.trim() }))
    .filter((row) => row.email !== "" || row.companyName !== "");
  return filled.every(isOutsideInvitee) ? filled : null;
}
