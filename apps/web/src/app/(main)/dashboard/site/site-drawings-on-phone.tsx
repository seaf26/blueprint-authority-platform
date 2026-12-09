"use client";

import { useCallback, useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import {
  type KeptDrawing,
  keptDrawingFile,
  keptDrawings,
  OUTBOX_UPDATED,
  phoneIsOffline,
  syncKeptDrawings,
} from "@/lib/offline/client";

import { OpenFieldDrawingButton } from "./drawing-markup/field-drawing-viewer";
import { siteOutboxCopy } from "./site-outbox-copy";

type CurrentDrawing = { shopDrawingId: string; fileVersionId: string; label: string };

function size(bytes: number, locale: DashboardLocale) {
  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", { maximumFractionDigits: 1 });
  return bytes >= 1048576 ? `${number.format(bytes / 1048576)} MB` : `${number.format(Math.ceil(bytes / 1024))} KB`;
}

/**
 * Spec 347 phase 4, on the contract handover page beside the field drawing list: keeps the current drawings on this
 * phone. Once kept, each later visit with signal updates them by itself (new revisions in, superseded ones out).
 */
export function KeepFieldDrawingsButton({
  locale,
  contractId,
  drawings,
}: {
  locale: DashboardLocale;
  contractId: string;
  drawings: CurrentDrawing[];
}) {
  const copy = siteOutboxCopy[locale].drawings;
  const [state, setState] = useState<
    { kind: "idle" | "failed" } | { kind: "busy"; done: number } | { kind: "kept"; count: number }
  >({ kind: "idle" });
  const [alreadyKept, setAlreadyKept] = useState(false);

  const sync = useCallback(async () => {
    setState({ kind: "busy", done: 0 });
    const count = await syncKeptDrawings(contractId, drawings, (done) => setState({ kind: "busy", done }));
    setState(count === null ? { kind: "failed" } : { kind: "kept", count });
    if (count !== null) setAlreadyKept(true);
  }, [contractId, drawings]);

  useEffect(() => {
    let alive = true;
    void keptDrawings(contractId).then((kept) => {
      if (!alive || !kept.length) return;
      setAlreadyKept(true);
      if (!phoneIsOffline()) void sync();
    });
    return () => {
      alive = false;
    };
  }, [contractId, sync]);

  if (!drawings.length) return null;
  return (
    <div className="flex flex-col items-start gap-1">
      <Button type="button" size="sm" variant="outline" disabled={state.kind === "busy"} onClick={() => void sync()}>
        {alreadyKept ? copy.update : copy.keep}
      </Button>
      <p className="text-muted-foreground min-h-4 text-xs" role="status" aria-live="polite">
        {state.kind === "busy"
          ? copy.keeping.replace("{done}", String(state.done)).replace("{total}", String(drawings.length))
          : null}
        {state.kind === "kept" ? copy.kept.replace("{count}", String(state.count)) : null}
        {state.kind === "failed" ? copy.failed : null}
      </p>
    </div>
  );
}

/** Spec 347 phase 4, on the Site page: the drawings kept on this phone for the open contract, openable with no signal. */
export function SiteDrawingsOnPhone({ locale, timeZone }: { locale: DashboardLocale; timeZone: string }) {
  const copy = siteOutboxCopy[locale].drawings;
  const contractId = useSearchParams().get("contractId") ?? "";
  const [items, setItems] = useState<KeptDrawing[]>([]);

  useEffect(() => {
    if (!contractId) return;
    const load = () => void keptDrawings(contractId).then(setItems);
    load();
    window.addEventListener(OUTBOX_UPDATED, load);
    return () => window.removeEventListener(OUTBOX_UPDATED, load);
  }, [contractId]);

  async function open(item: KeptDrawing) {
    const blob = await keptDrawingFile(item.fileVersionId);
    if (!blob) return;
    const url = URL.createObjectURL(new File([blob], item.filename, { type: blob.type || "application/pdf" }));
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener";
    link.download = item.filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  if (!items.length) return null;
  return (
    <Card lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <CardHeader>
        <CardTitle>{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {items.map((item) => (
            <li key={item.fileVersionId} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="font-medium">
                  <bdi dir="auto">{item.label}</bdi>
                </p>
                <p className="text-muted-foreground text-xs">
                  {copy.savedAt
                    .replace("{when}", formatProjectDateTime(item.savedAt, locale, timeZone))
                    .replace("{size}", size(item.size, locale))}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <OpenFieldDrawingButton
                  locale={locale}
                  contractId={contractId}
                  shopDrawingId={item.shopDrawingId}
                  fileVersionId={item.fileVersionId}
                  label={item.label}
                />
                <Button type="button" size="sm" variant="outline" onClick={() => void open(item)}>
                  {copy.open}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
