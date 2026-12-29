"use client";

import { type FormEvent, type ReactNode, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  type EquipmentSite,
  equipmentCopy,
  MACHINE_STATUSES,
  MAX_PAPER_BYTES,
  type Machine,
  type MachineInput,
  PAPER_FILE_TYPES,
  PAPER_TYPES,
  type Paper,
  type PaperInput,
  type PaperType,
  sendEquipment,
} from "@/lib/company/equipment";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is the child, inside the label.
    <label className="block space-y-1.5 text-sm">
      <span className="font-medium">
        {label}
        {hint ? <span className="text-muted-foreground font-normal"> ({hint})</span> : null}
      </span>
      {children}
    </label>
  );
}

function Tick({
  label,
  help,
  checked,
  onChange,
}: {
  label: string;
  help: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 rounded-md border p-3 text-sm">
      <input
        className="accent-primary mt-0.5 size-4 shrink-0"
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground block">{help}</span>
      </span>
    </label>
  );
}

function FormEnd({
  locale,
  busy,
  error,
  onCancel,
}: {
  locale: DashboardLocale;
  busy: boolean;
  error: string;
  onCancel: () => void;
}) {
  const copy = equipmentCopy[locale];
  return (
    <>
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          {copy.cancel}
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? copy.saving : copy.save}
        </Button>
      </div>
    </>
  );
}

const NEW_MACHINE: MachineInput = {
  code: "",
  name: "",
  ownership: "owned",
  rentedFrom: null,
  rentEndsOn: null,
  contractId: null,
  placeNote: null,
  status: "free",
  onList: true,
};

type FormProps = {
  locale: DashboardLocale;
  onSaved: (machine: Machine) => void;
  onCancel: () => void;
};

export function MachineForm({
  locale,
  machine,
  sites,
  onSaved,
  onCancel,
}: FormProps & { machine: Machine | null; sites: EquipmentSite[] }) {
  const copy = equipmentCopy[locale];
  const [draft, setDraft] = useState<MachineInput>(() =>
    machine
      ? {
          code: machine.code,
          name: machine.name,
          ownership: machine.ownership,
          rentedFrom: machine.rentedFrom,
          rentEndsOn: machine.rentEndsOn,
          contractId: machine.contractId,
          placeNote: machine.placeNote,
          status: machine.status,
          onList: machine.onList,
        }
      : NEW_MACHINE,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (patch: Partial<MachineInput>) => setDraft((current) => ({ ...current, ...patch }));
  // The place it is at now stays in the list even when that contract is no longer running.
  const places = [...sites];
  if (machine?.contractId && !sites.some(({ contractId }) => contractId === machine.contractId)) {
    places.push({ contractId: machine.contractId, projectId: "", project: machine.project ?? machine.contractId });
  }

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const input: MachineInput = {
      ...draft,
      code: draft.code.trim(),
      name: draft.name.trim(),
      rentedFrom: draft.ownership === "rented" ? draft.rentedFrom?.trim() || null : null,
      rentEndsOn: draft.ownership === "rented" ? draft.rentEndsOn : null,
      placeNote: draft.placeNote?.trim() || null,
    };
    const result = await sendEquipment(
      machine ? `/api/company/equipment/${machine.id}` : "/api/company/equipment",
      machine ? "PUT" : "POST",
      { machine: input, recordVersion: machine?.recordVersion ?? 0 },
      copy,
    );
    setBusy(false);
    if (result.ok) onSaved(result.machine);
    else setError(result.error);
  };

  return (
    <form className="space-y-4" onSubmit={save}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={copy.name}>
          <Input
            required
            maxLength={120}
            dir="auto"
            placeholder={copy.namePlaceholder}
            value={draft.name}
            onChange={(event) => set({ name: event.target.value })}
          />
        </Field>
        <Field label={copy.code}>
          <Input
            required
            maxLength={40}
            dir="auto"
            value={draft.code}
            onChange={(event) => set({ code: event.target.value })}
          />
        </Field>
        <Field label={copy.ownership}>
          <NativeSelect
            className="w-full"
            value={draft.ownership}
            onChange={(event) => set({ ownership: event.target.value === "rented" ? "rented" : "owned" })}
          >
            <option value="owned">{copy.owned}</option>
            <option value="rented">{copy.rented}</option>
          </NativeSelect>
        </Field>
        <Field label={copy.statusField}>
          <NativeSelect
            className="w-full"
            value={draft.status}
            onChange={(event) => set({ status: event.target.value as MachineInput["status"] })}
          >
            {MACHINE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {copy.status[status]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {draft.ownership === "rented" ? (
          <>
            <Field label={copy.rentedFromField} hint={copy.optional}>
              <Input
                maxLength={160}
                dir="auto"
                value={draft.rentedFrom ?? ""}
                onChange={(event) => set({ rentedFrom: event.target.value })}
              />
            </Field>
            <Field label={copy.rentEndsOn} hint={copy.optional}>
              <Input
                type="date"
                value={draft.rentEndsOn ?? ""}
                onChange={(event) => set({ rentEndsOn: event.target.value || null })}
              />
            </Field>
          </>
        ) : null}
        <Field label={copy.place}>
          <NativeSelect
            className="w-full"
            disabled={machine?.placeByHand === false}
            value={draft.contractId ?? ""}
            onChange={(event) => set({ contractId: event.target.value || null })}
          >
            <option value="">{copy.yard}</option>
            {places.map((site) => (
              <option
                key={site.contractId}
                value={site.contractId}
                disabled={machine?.blocked === true && site.contractId !== machine.contractId}
              >
                {site.project}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={copy.placeNote} hint={copy.optional}>
          <Input
            maxLength={160}
            dir="auto"
            value={draft.placeNote ?? ""}
            onChange={(event) => set({ placeNote: event.target.value })}
          />
        </Field>
      </div>
      {machine?.placeByHand === false ? <p className="text-muted-foreground text-sm">{copy.placeFollows}</p> : null}
      {machine?.blocked && machine.placeByHand ? <p className="text-destructive text-sm">{copy.placeBlocked}</p> : null}
      {machine ? (
        <Tick
          label={copy.offList}
          help={copy.offListHelp}
          checked={!draft.onList}
          onChange={(off) => set({ onList: !off })}
        />
      ) : null}
      <FormEnd locale={locale} busy={busy} error={error} onCancel={onCancel} />
    </form>
  );
}

/** Three uses: a new paper, the renewed copy of one (new file and date), or a correction of its details (no file). */
export function PaperForm({
  locale,
  machine,
  paper,
  renew,
  onSaved,
  onCancel,
}: FormProps & { machine: Machine; paper: Paper | null; renew: boolean }) {
  const copy = equipmentCopy[locale];
  const correcting = paper !== null && !renew;
  const [draft, setDraft] = useState<PaperInput>({
    type: paper?.type ?? "machine-licence",
    title: paper?.title ?? null,
    holderName: paper?.holderName ?? null,
    validUntil: correcting ? paper.validUntil : "",
    mustHave: paper?.mustHave ?? false,
  });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const set = (patch: Partial<PaperInput>) => setDraft((current) => ({ ...current, ...patch }));

  const send = async (path: string, method: "POST" | "PUT", body: unknown) => {
    setBusy(true);
    setError("");
    const result = await sendEquipment(path, method, body, copy);
    setBusy(false);
    if (result.ok) onSaved(result.machine);
    else setError(result.error);
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    const input: PaperInput = {
      ...draft,
      title: draft.type === "other" ? draft.title?.trim() || null : null,
      holderName: draft.type === "operator-licence" ? draft.holderName?.trim() || null : null,
    };
    if (correcting) {
      void send(`/api/company/equipment-papers/${paper.id}`, "PUT", {
        paper: input,
        recordVersion: paper.recordVersion,
      });
      return;
    }
    if (!file) return;
    if (file.size > MAX_PAPER_BYTES) {
      setError(copy.errors.TOO_BIG);
      return;
    }
    const form = new FormData();
    form.set("file", file, file.name);
    form.set("paper_type", input.type);
    form.set("title", input.title ?? "");
    form.set("holder_name", input.holderName ?? "");
    form.set("valid_until", input.validUntil);
    form.set("must_have", input.mustHave ? "1" : "0");
    form.set("replaces_paper_id", paper?.id ?? "");
    void send(`/api/company/equipment/${machine.id}/papers`, "POST", form);
  };

  return (
    <form className="space-y-4" onSubmit={save}>
      {/* A renewal is the same paper again, so only its new file and date are asked for. */}
      {renew ? null : (
        <Field label={copy.paperType}>
          <NativeSelect
            className="w-full"
            value={draft.type}
            onChange={(event) => set({ type: event.target.value as PaperType })}
          >
            {PAPER_TYPES.map((type) => (
              <option key={type} value={type}>
                {copy.types[type]}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      {draft.type === "other" && !renew ? (
        <Field label={copy.paperTitleField}>
          <Input
            required
            maxLength={120}
            dir="auto"
            value={draft.title ?? ""}
            onChange={(event) => set({ title: event.target.value })}
          />
        </Field>
      ) : null}
      {draft.type === "operator-licence" ? (
        <Field label={copy.holderName}>
          <Input
            required
            maxLength={120}
            dir="auto"
            value={draft.holderName ?? ""}
            onChange={(event) => set({ holderName: event.target.value })}
          />
        </Field>
      ) : null}
      {correcting ? null : (
        <Field label={copy.file}>
          <Input
            required
            type="file"
            accept={PAPER_FILE_TYPES}
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
          <span className="text-muted-foreground block text-xs">
            {copy.fileHelp} {renew ? copy.renewHelp : ""}
          </span>
        </Field>
      )}
      <Field label={copy.validUntilField}>
        <Input
          required
          type="date"
          value={draft.validUntil}
          onChange={(event) => set({ validUntil: event.target.value })}
        />
      </Field>
      <Tick
        label={copy.mustHaveField}
        help={copy.mustHaveHelp}
        checked={draft.mustHave}
        onChange={(mustHave) => set({ mustHave })}
      />
      {correcting && !removing ? (
        <Button type="button" size="sm" variant="ghost" onClick={() => setRemoving(true)}>
          {copy.remove}
        </Button>
      ) : null}
      {correcting && removing ? (
        <div className="bg-destructive-bg flex flex-wrap items-center gap-3 rounded-md p-3 text-sm">
          <p className="text-destructive min-w-0 flex-1 basis-48">{copy.removeSure}</p>
          <Button
            type="button"
            variant="destructive"
            disabled={busy}
            onClick={() =>
              void send(`/api/company/equipment-papers/${paper.id}/remove`, "POST", {
                recordVersion: paper.recordVersion,
              })
            }
          >
            {copy.removeYes}
          </Button>
        </div>
      ) : null}
      <FormEnd locale={locale} busy={busy} error={error} onCancel={onCancel} />
    </form>
  );
}
