"use client";

import { useState } from "react";

import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { csrfToken } from "@/lib/onboarding-client";

import type { ExportList } from "./design-exports.mjs";

type State = { kind: "idle" } | { kind: "busy" } | { kind: "done"; rows: number } | { kind: "failed" };

/**
 * Downloads one list as CSV through a same-origin route, which records the download before sending it. Design lists
 * use the design route; other lists pass their own route in `endpoint`.
 */
export function ExportCsvButton({
  locale,
  projectId,
  list,
  endpoint,
  label,
}: {
  locale: DashboardLocale;
  projectId: string;
  list: ExportList | "activity-log" | "payment-ledger" | "payment-accounting";
  endpoint?: string;
  /** Button text when one card offers more than one download. */
  label?: string;
}) {
  const copy = dashboardMessages[locale].designExports;
  const [state, setState] = useState<State>({ kind: "idle" });

  async function download() {
    const csrf = csrfToken();
    if (!csrf) {
      setState({ kind: "failed" });
      return;
    }
    setState({ kind: "busy" });
    try {
      const response = await fetch(
        endpoint ?? `/api/projects/${encodeURIComponent(projectId)}/design/exports/${encodeURIComponent(list)}`,
        { method: "POST", credentials: "same-origin", headers: { "X-CSRF-Token": csrf } },
      );
      if (!response.ok || !(response.headers.get("content-type") ?? "").startsWith("text/csv")) {
        setState({ kind: "failed" });
        return;
      }
      const name = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? `${list}.csv`;
      const rows = Number(response.headers.get("x-export-rows") ?? "0");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setState({ kind: "done", rows: Number.isFinite(rows) ? rows : 0 });
    } catch {
      setState({ kind: "failed" });
    }
  }

  const number = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB");
  return (
    <div className="flex flex-col items-start gap-1">
      <Button type="button" variant="outline" size="sm" onClick={download} disabled={state.kind === "busy"}>
        <Download aria-hidden="true" />
        {label ?? copy.downloadCsv}
      </Button>
      <p className="text-muted-foreground min-h-4 text-xs" role="status" aria-live="polite">
        {state.kind === "busy" ? copy.preparing : null}
        {state.kind === "done" ? interpolate(copy.downloaded, { count: number.format(state.rows) }) : null}
        {state.kind === "failed" ? copy.failed : null}
      </p>
    </div>
  );
}
