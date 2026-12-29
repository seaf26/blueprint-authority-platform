"use client";

import { type FormEvent, useState } from "react";

import { CircleCheck } from "lucide-react";

import { FileDropInput } from "@/components/file-drop-input";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { fillText, MAX_PAPER_BYTES, sendChange } from "@/lib/company/equipment";
import { type Breakdown, breakdownCopy, PHOTO_TYPES, type ReportMachine } from "@/lib/company/equipment-care";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { phoneIsOffline, queueOutboxItem } from "@/lib/offline/client";

import { machineBreakdownFields, machineBreakdownOutboxItem } from "../../../site/site-offline-items.mjs";
import { siteOutboxCopy } from "../../../site/site-outbox-copy";
import { type PendingVoiceNote, SiteVoiceNoteRecorder } from "../../../site/site-voice-notes";
import { Field } from "../equipment-forms";

type Props = {
  locale: DashboardLocale;
  /** The contract the machine is on; null when whoever looks after the list reports any machine. */
  contractId: string | null;
  machines: readonly ReportMachine[];
  onSaved?: (breakdown: Breakdown) => void;
};

/**
 * "A machine has stopped" (spec 376): the machine, and a photo, a voice note or a few words. From a site it also works
 * with no signal: the report is kept on the phone and sent with the same id, so it never arrives twice.
 */
export function BreakdownReportForm({ locale, contractId, machines, onSaved }: Props) {
  const copy = breakdownCopy[locale];
  const [id, setId] = useState(() => crypto.randomUUID());
  const [machineId, setMachineId] = useState(machines.length === 1 ? machines[0].id : "");
  const [photo, setPhoto] = useState<File | null>(null);
  const [voice, setVoice] = useState<PendingVoiceNote[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const chosen = machines.find((machine) => machine.id === machineId);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    if (!chosen) return;
    if (!photo && voice.length === 0 && note.trim() === "") return setError(copy.needsOne);
    if (photo && photo.size > MAX_PAPER_BYTES) return setError(copy.errors.TOO_BIG);
    setBusy(true);
    const report = { breakdownId: id, machineId, contractId, note: note.trim(), photo, voice: voice[0]?.blob ?? null };
    const keep = async () => {
      if (contractId === null) return setError(copy.errors.failed);
      const label = `${chosen.name} ${chosen.code}`;
      const kept = await queueOutboxItem(machineBreakdownOutboxItem({ ...report, contractId, label, now: new Date() }));
      if (kept) setDone(siteOutboxCopy[locale].keptOnPhone);
      else setError(siteOutboxCopy[locale].couldNotKeep);
    };
    if (contractId !== null && phoneIsOffline()) await keep();
    else {
      const body = new FormData();
      for (const [name, value] of machineBreakdownFields(report)) {
        if (typeof value === "string") body.append(name, value);
        else body.append(name, value.blob, value.filename);
      }
      const result = await sendChange<Breakdown>("/api/company/equipment-breakdowns", "POST", body, copy.errors);
      if (result.ok) {
        setDone(copy.sent);
        onSaved?.(result.data);
      } else if (result.offline) await keep();
      else setError(result.error);
    }
    setBusy(false);
  };
  const again = () => {
    for (const { url } of voice) URL.revokeObjectURL(url);
    setId(crypto.randomUUID());
    setMachineId("");
    setPhoto(null);
    setVoice([]);
    setNote("");
    setDone("");
  };

  if (done) {
    return (
      <div className="space-y-3 text-sm" role="status">
        <p className="flex gap-2 font-medium">
          <CircleCheck aria-hidden className="text-success mt-0.5 size-4 shrink-0" />
          {done}
        </p>
        {contractId === null ? null : (
          <Button type="button" variant="outline" onClick={again}>
            {copy.another}
          </Button>
        )}
      </div>
    );
  }
  return (
    <form className="space-y-4" onSubmit={submit}>
      <Field label={copy.machine}>
        <NativeSelect
          className="w-full"
          required
          disabled={busy}
          value={machineId}
          onChange={(event) => setMachineId(event.target.value)}
        >
          <option value="">{copy.chooseMachine}</option>
          {machines.map((machine) => (
            <option key={machine.id} value={machine.id}>
              {machine.stopped
                ? fillText(copy.alreadyStopped, { machine: `${machine.name} ${machine.code}` })
                : `${machine.name} ${machine.code}`}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {chosen?.stopped ? <p className="text-warning text-sm">{copy.alreadyHelp}</p> : null}
      <div className="space-y-1.5 text-sm">
        <p className="font-medium">{copy.photoField}</p>
        <FileDropInput
          aria-label={copy.photoField}
          accept={PHOTO_TYPES}
          capture="environment"
          disabled={busy}
          onChange={(event) => {
            setPhoto(event.target.files?.[0] ?? null);
            setError("");
          }}
        />
      </div>
      <SiteVoiceNoteRecorder
        locale={locale}
        disabled={busy}
        notes={voice}
        max={1}
        title={copy.voiceTitle}
        help={copy.voiceHelp}
        onChange={(notes) => {
          setVoice(notes);
          setError("");
        }}
      />
      <Field label={copy.note} hint={copy.optional}>
        <Textarea
          rows={2}
          maxLength={500}
          dir="auto"
          disabled={busy}
          placeholder={copy.notePlaceholder}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="min-h-11 w-full sm:w-auto" disabled={busy}>
        {busy ? copy.sending : copy.send}
      </Button>
    </form>
  );
}
