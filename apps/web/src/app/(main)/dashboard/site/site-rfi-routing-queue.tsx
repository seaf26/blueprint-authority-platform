"use client";

import { useCallback, useEffect, useState } from "react";

import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { type DashboardLocale, dashboardMessages, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";

type Rfi = {
  id: string;
  businessVersion: number;
  subject: string;
  question: string;
  attachmentCount: number;
  submittedAt: string;
};
type Account = { id: string; label: string };
type Inbox = { status: string; items?: Rfi[]; assignableAccounts?: Account[] };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function SiteRfiRoutingQueue({ locale, timeZone }: { locale: DashboardLocale; timeZone: string }) {
  const search = useSearchParams();
  const contractId = search.get("contractId");
  const copy = dashboardMessages[locale].siteInspection.rfiRouting;
  const [state, setState] = useState<"loading" | "ready" | "unavailable" | "hidden">("loading");
  const [items, setItems] = useState<Rfi[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [commands, setCommands] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const csrf =
    typeof document === "undefined" ? "" : (document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "");

  const refresh = useCallback(async (id: string, alive?: () => boolean) => {
    try {
      const response = await fetch(`/api/contracts/${encodeURIComponent(id)}/site-rfi-routing-options`, {
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as Inbox | null;
      if (alive && !alive()) return;
      if (response.status === 401 || response.status === 403 || response.status === 404) return setState("hidden");
      if (!response.ok || !Array.isArray(body?.items) || !Array.isArray(body.assignableAccounts))
        return setState("unavailable");
      setItems(body.items);
      setAccounts(body.assignableAccounts);
      setSelected((previous) =>
        Object.fromEntries(
          body.items?.map((item) => [item.id, previous[item.id] ?? body.assignableAccounts?.[0]?.id ?? ""]) ?? [],
        ),
      );
      setState("ready");
    } catch {
      if (!alive || alive()) setState("unavailable");
    }
  }, []);

  useEffect(() => {
    let alive = true;
    if (!contractId || !UUID.test(contractId)) {
      setState("hidden");
      return;
    }
    void refresh(contractId, () => alive);
    return () => {
      alive = false;
    };
  }, [contractId, refresh]);

  async function assign(rfi: Rfi) {
    if (!contractId || !selected[rfi.id]) return;
    const commandId = commands[rfi.id] ?? crypto.randomUUID();
    setCommands((previous) => ({ ...previous, [rfi.id]: commandId }));
    setBusy(rfi.id);
    setMessage("");
    try {
      const response = await fetch(
        `/api/contracts/${encodeURIComponent(contractId)}/site-rfis/${encodeURIComponent(rfi.id)}/assign`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
          body: JSON.stringify({
            commandId,
            businessVersion: rfi.businessVersion,
            assignedCustomerAccountId: selected[rfi.id],
          }),
        },
      );
      if (response.ok) {
        setCommands((previous) => {
          const next = { ...previous };
          delete next[rfi.id];
          return next;
        });
        setMessage(copy.messages.routed);
        await refresh(contractId);
      } else if (response.status === 409) {
        setMessage(copy.messages.conflict);
        await refresh(contractId);
      } else {
        setMessage(copy.messages.assignmentUnconfirmed);
      }
    } catch {
      setMessage(copy.messages.interrupted);
    } finally {
      setBusy("");
    }
  }

  if (state === "hidden") return null;
  return (
    <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      <Card>
        <CardHeader>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{copy.description}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {state === "loading" ? <p role="status">{copy.loading}</p> : null}
          {state === "unavailable" ? <p role="status">{copy.unavailable}</p> : null}
          {state === "ready" && items.length === 0 ? <p role="status">{copy.empty}</p> : null}
          {items.map((item) => (
            <article key={item.id} id={`site-rfi-routing-${item.id}`} className="rounded-md border p-4">
              <h3 className="font-medium">{item.subject}</h3>
              <p dir="auto" className="text-muted-foreground mt-2 text-sm whitespace-pre-wrap">{item.question}</p>
              <div className="text-muted-foreground mt-2 flex flex-wrap gap-x-2 text-xs">
                <span>
                  {interpolate(copy.submittedAt, {
                    date: formatProjectDateTime(item.submittedAt, locale, timeZone),
                  })}
                </span>
                <span>
                  {interpolate(copy.attachments, { count: new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB").format(item.attachmentCount) })}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-end gap-3">
                <label htmlFor={`site-rfi-assignee-${item.id}`} className="flex min-w-60 flex-col gap-2 text-sm">
                  {copy.assignTo}
                  <NativeSelect
                    id={`site-rfi-assignee-${item.id}`}
                    value={selected[item.id] ?? ""}
                    disabled={busy === item.id || accounts.length === 0}
                    onChange={(event) => setSelected((previous) => ({ ...previous, [item.id]: event.target.value }))}
                  >
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.label}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <Button type="button" disabled={busy === item.id || !selected[item.id]} onClick={() => void assign(item)}>
                  {busy === item.id ? copy.routing : copy.routeQuestion}
                </Button>
              </div>
            </article>
          ))}
          {state === "ready" && accounts.length === 0 && items.length > 0 ? (
            <p role="status">{copy.noEligibleEngineer}</p>
          ) : null}
          {message ? (
            <p role="status" aria-live="polite">
              {message}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
