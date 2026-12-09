"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";

import { ArrowUpRight, Cloud, Hand, MapPin, Pencil, Ruler, Square, Trash2, Type, Undo2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { MarkupShape } from "@/server/auth/field-drawing-markups";

import { COLORS, parseMetres, SHEET_SCALES } from "./markup-geometry.mjs";
import type { drawingViewerCopy } from "./viewer-copy";

export type MarkupTool = "move" | "pen" | "arrow" | "rect" | "cloud" | "text" | "pin" | "measure";
export type MarkupColor = NonNullable<MarkupShape["color"]>;
type Copy = (typeof drawingViewerCopy)["en" | "ar"];

const TOOLS: Array<{ tool: MarkupTool; Icon: typeof Hand }> = [
  { tool: "move", Icon: Hand },
  { tool: "pen", Icon: Pencil },
  { tool: "arrow", Icon: ArrowUpRight },
  { tool: "rect", Icon: Square },
  { tool: "cloud", Icon: Cloud },
  { tool: "text", Icon: Type },
  { tool: "pin", Icon: MapPin },
  { tool: "measure", Icon: Ruler },
];
const COLOR_NAMES = Object.keys(COLORS) as MarkupColor[];

/** Spec 348 phase 3: the tool row shown while marking up. */
export function MarkupToolRow({
  copy,
  tool,
  color,
  onTool,
  onColor,
}: {
  copy: Copy;
  tool: MarkupTool;
  color: MarkupColor;
  onTool: (tool: MarkupTool) => void;
  onColor: (color: MarkupColor) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1 border-b px-2 py-1">
      <div role="toolbar" aria-label={copy.tools} className="flex items-center gap-1">
        {TOOLS.map(({ tool: item, Icon }) => (
          <Button
            key={item}
            type="button"
            size="icon"
            variant={tool === item ? "default" : "ghost"}
            aria-pressed={tool === item}
            aria-label={copy.tool[item]}
            title={copy.tool[item]}
            onClick={() => onTool(item)}
          >
            <Icon aria-hidden="true" />
          </Button>
        ))}
      </div>
      <fieldset className="flex items-center gap-1 border-s ps-2">
        <legend className="sr-only">{copy.colours}</legend>
        {COLOR_NAMES.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={color === name}
            aria-label={copy.colour[name]}
            title={copy.colour[name]}
            onClick={() => onColor(name)}
            className="flex size-9 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span
              aria-hidden="true"
              className={`block size-6 rounded-full border-2 ${color === name ? "border-foreground" : "border-transparent"}`}
              style={{ backgroundColor: COLORS[name] }}
            />
          </button>
        ))}
      </fieldset>
    </div>
  );
}

/** Asks for the words of a text mark; the drawing stays visible above. */
export function MarkupTextForm({
  copy,
  onAdd,
  onCancel,
}: {
  copy: Copy;
  onAdd: (text: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = value.trim();
    if (text) onAdd(text.slice(0, 500));
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2 border-t p-2">
      <label className="sr-only" htmlFor="markup-text">
        {copy.textLabel}
      </label>
      <input
        ref={input}
        id="markup-text"
        dir="auto"
        maxLength={500}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={copy.textLabel}
        className="h-10 min-w-0 flex-1 rounded-md border bg-background px-3 text-base"
      />
      <Button type="submit" disabled={!value.trim()}>
        {copy.addText}
      </Button>
      <Button type="button" variant="ghost" onClick={onCancel}>
        {copy.cancel}
      </Button>
    </form>
  );
}

/** A short confirmation shown in place of the action bar (share, discard, leave). */
export function MarkupConfirm({
  title,
  body,
  confirmLabel,
  cancelLabel,
  destructive,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive?: boolean;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => cancel.current?.focus(), []);
  return (
    <div
      role="alertdialog"
      aria-labelledby="markup-confirm-title"
      aria-describedby="markup-confirm-body"
      className="border-t p-3"
    >
      <p id="markup-confirm-title" className="font-medium">
        {title}
      </p>
      <p id="markup-confirm-body" className="text-muted-foreground mt-1 text-sm">
        {body}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant={destructive ? "destructive" : "default"} disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button ref={cancel} type="button" variant="outline" disabled={busy} onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
    </div>
  );
}

/** Save draft / Share / Discard, with what happened last. */
export function MarkupActionBar({
  copy,
  busy,
  dirty,
  hasShapes,
  canUndo,
  onUndo,
  saved,
  message,
  onSave,
  onShare,
  onDiscard,
  onFinish,
}: {
  copy: Copy;
  busy: boolean;
  dirty: boolean;
  hasShapes: boolean;
  canUndo: boolean;
  onUndo: () => void;
  saved: boolean;
  message: { text: string; error: boolean } | null;
  onSave: () => void;
  onShare: () => void;
  onDiscard: () => void;
  onFinish: () => void;
}) {
  return (
    <div className="border-t p-2">
      <p
        className={`min-h-5 px-1 text-sm ${message?.error ? "text-destructive" : "text-muted-foreground"}`}
        role={message?.error ? "alert" : "status"}
      >
        {busy ? copy.saving : (message?.text ?? (dirty ? copy.unsaved : ""))}
      </p>
      <div className="mt-1 flex flex-wrap gap-2">
        <Button
          type="button"
          size="icon"
          variant="outline"
          disabled={busy || !canUndo}
          onClick={onUndo}
          aria-label={copy.undo}
          title={copy.undo}
        >
          <Undo2 aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
        <Button type="button" variant="outline" disabled={busy || !dirty} onClick={onSave}>
          {copy.saveDraft}
        </Button>
        <Button type="button" disabled={busy || !hasShapes} onClick={onShare}>
          {copy.share}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy || (!saved && !hasShapes)}
          onClick={onDiscard}
          aria-label={copy.discard}
          title={copy.discard}
        >
          <Trash2 aria-hidden="true" />
        </Button>
        <Button type="button" variant="ghost" className="ms-auto" disabled={busy} onClick={onFinish}>
          {copy.finish}
        </Button>
      </div>
    </div>
  );
}

/**
 * Spec 348 phase 4: set the scale from the sheet scale (1:N) or from a line drawn along a known dimension.
 * `knownLineDrawn` says whether that line is on the drawing yet.
 */
export function MarkupScalePanel({
  copy,
  formatNumber,
  calibrating,
  knownLineDrawn,
  onSheetScale,
  onStartKnown,
  onKnownLength,
  onCancel,
}: {
  copy: Copy;
  formatNumber: (value: number) => string;
  calibrating: boolean;
  knownLineDrawn: boolean;
  onSheetScale: (denominator: number) => void;
  onStartKnown: () => void;
  onKnownLength: (metres: number) => void;
  onCancel: () => void;
}) {
  const [denominator, setDenominator] = useState(100);
  const [metres, setMetres] = useState("");
  const [error, setError] = useState(false);
  const submitKnown = (event: FormEvent) => {
    event.preventDefault();
    const value = parseMetres(metres);
    if (value === null) setError(true);
    else onKnownLength(value);
  };
  return (
    <section aria-labelledby="markup-scale-title" className="border-t p-3">
      <h2 id="markup-scale-title" className="font-medium">
        {copy.scaleTitle}
      </h2>
      {calibrating ? (
        knownLineDrawn ? (
          <form onSubmit={submitKnown} className="mt-2 flex flex-wrap items-end gap-2">
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
              {copy.knownMetres}
              <input
                inputMode="decimal"
                dir="ltr"
                value={metres}
                aria-invalid={error}
                aria-describedby={error ? "markup-scale-error" : undefined}
                onChange={(event) => {
                  setMetres(event.target.value);
                  setError(false);
                }}
                className="h-10 rounded-md border bg-background px-3 text-base"
              />
            </label>
            <Button type="submit">{copy.knownApply}</Button>
            <Button type="button" variant="ghost" onClick={onStartKnown}>
              {copy.knownRedraw}
            </Button>
            {error ? (
              <p id="markup-scale-error" role="alert" className="text-destructive w-full text-sm">
                {copy.knownInvalid}
              </p>
            ) : null}
          </form>
        ) : (
          <p className="text-muted-foreground mt-1 text-sm" role="status">
            {copy.knownDraw}
          </p>
        )
      ) : (
        <>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-sm">
              {copy.sheetScale}
              <select
                dir="ltr"
                value={denominator}
                onChange={(event) => setDenominator(Number(event.target.value))}
                className="h-10 rounded-md border bg-background px-2 text-base"
              >
                {SHEET_SCALES.map((value) => (
                  <option key={value} value={value}>
                    {formatNumber(1)}:{formatNumber(value)}
                  </option>
                ))}
              </select>
            </label>
            <Button type="button" onClick={() => onSheetScale(denominator)}>
              {copy.useSheetScale}
            </Button>
          </div>
          <p className="text-muted-foreground mt-2 text-xs">{copy.scaleWarning}</p>
          <Button type="button" variant="outline" className="mt-2" onClick={onStartKnown}>
            {copy.knownLength}
          </Button>
        </>
      )}
      <div className="mt-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {copy.cancel}
        </Button>
      </div>
    </section>
  );
}

export type RaiseOptions =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; ncr: boolean; rfi: boolean; discipline: string };

/** Spec 348 phase 5: what a tapped pin can start. Only shared marks start an NCR or RFI. */
export function MarkupPinCard({
  copy,
  pinLabel,
  text,
  shared,
  options,
  busy,
  onRaise,
  onClose,
}: {
  copy: Copy;
  pinLabel: string;
  text: string | null;
  shared: boolean;
  options: RaiseOptions;
  busy: boolean;
  onRaise: (kind: "ncr" | "rfi") => void;
  onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  let body: React.ReactNode;
  if (!shared) body = <p className="text-muted-foreground text-sm">{copy.raiseShareFirst}</p>;
  else if (options.status === "loading")
    body = (
      <p role="status" className="text-muted-foreground text-sm">
        {copy.raiseChecking}
      </p>
    );
  else if (options.status === "failed")
    body = (
      <p role="alert" className="text-destructive text-sm">
        {copy.raiseFailed}
      </p>
    );
  else if (!options.ncr && !options.rfi) body = <p className="text-muted-foreground text-sm">{copy.raiseNone}</p>;
  else
    body = (
      <>
        <p className="text-muted-foreground text-sm">{copy.raiseHint}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {options.ncr ? (
            <Button type="button" disabled={busy} onClick={() => onRaise("ncr")}>
              {copy.raiseNcr}
            </Button>
          ) : null}
          {options.rfi ? (
            <Button type="button" disabled={busy} onClick={() => onRaise("rfi")}>
              {copy.raiseRfi}
            </Button>
          ) : null}
        </div>
        {busy ? (
          <p role="status" className="text-muted-foreground mt-2 text-sm">
            {copy.raisePreparing}
          </p>
        ) : null}
      </>
    );
  return (
    <section aria-labelledby="markup-pin-title" className="border-t p-3">
      <h2 id="markup-pin-title" ref={heading} tabIndex={-1} className="font-medium outline-none">
        {pinLabel}
      </h2>
      {text ? (
        <p className="mt-1 text-sm" dir="auto">
          {text}
        </p>
      ) : null}
      <div className="mt-2">{body}</div>
      <Button type="button" variant="ghost" className="mt-2" disabled={busy} onClick={onClose}>
        {copy.close}
      </Button>
    </section>
  );
}
