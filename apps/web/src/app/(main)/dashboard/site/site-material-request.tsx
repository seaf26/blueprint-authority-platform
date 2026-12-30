"use client";

import { useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { type DashboardLocale, interpolate } from "@/lib/i18n/dashboard-locale";
import { formatProjectDateTime } from "@/lib/i18n/project-date";
import { keepSiteList, phoneIsOffline, queueOutboxItem, readSiteList } from "@/lib/offline/client";
import {
  isMaterialRequestBoard,
  type MaterialRequestBoard,
  materialRequestError,
  materialRequestsCopy,
  requestLabel,
} from "@/lib/purchasing/material-requests";
import { sendPurchasing } from "@/lib/purchasing/send";

import { type MaterialRequestContent, MaterialRequestForm } from "./material-requests/material-request-form";
import { materialRequestOutboxItem } from "./site-offline-items.mjs";
import { siteOutboxCopy } from "./site-outbox-copy";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What the form needs without signal: the BOQ lines and who is asking. The requests themselves stay off the phone. */
type FormOptions = Pick<MaterialRequestBoard, "canAsk" | "canLink" | "today" | "workItems">;

const optionsOf = ({ canAsk, canLink, today, workItems }: FormOptions): FormOptions => ({
  canAsk,
  canLink,
  today,
  workItems,
});

/**
 * Asking for material from the Site page (spec 364), where work without signal is already kept. Renders nothing for
 * people who cannot ask, so no button shows for them.
 */
export function SiteMaterialRequestForm({ locale, timeZone }: { locale: DashboardLocale; timeZone: string }) {
  const search = useSearchParams();
  const contractId = search.get("contractId") ?? "";
  const projectId = search.get("projectId") ?? "";
  const all = materialRequestsCopy[locale];
  const outbox = siteOutboxCopy[locale];
  const [options, setOptions] = useState<FormOptions | null>(null);
  const [keptAt, setKeptAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // One id per request, kept over retries: a lost answer never files the same request twice.
  const requestId = useRef(crypto.randomUUID());
  const [formKey, setFormKey] = useState(0);

  useEffect(() => {
    setOptions(null);
    setKeptAt(null);
    if (!UUID.test(contractId)) return;
    let live = true;
    const listKey = `material-request-options:${contractId}`;
    void (async () => {
      try {
        const response = await fetch(`/api/contracts/${encodeURIComponent(contractId)}/material-requests`, {
          cache: "no-store",
        });
        const body = (await response.json().catch(() => null)) as { data?: unknown } | null;
        if (response.ok && isMaterialRequestBoard(body?.data)) {
          const fresh = optionsOf(body.data);
          if (live) setOptions(fresh);
          void keepSiteList(listKey, fresh);
          return;
        }
        // The server answered: a refusal is final, the phone's copy must not bring the form back.
        if (response.status < 500) return;
      } catch {
        // No signal: fall through to the copy on the phone.
      }
      const kept = await readSiteList<FormOptions>(listKey);
      if (!live || !kept || !Array.isArray(kept.value?.workItems)) return;
      setOptions(kept.value);
      setKeptAt(kept.savedAt);
    })();
    return () => {
      live = false;
    };
  }, [contractId]);

  if (!options?.canAsk) return null;

  function finish(message: string) {
    requestId.current = crypto.randomUUID();
    setFormKey((current) => current + 1);
    setDone(message);
  }

  async function keepOnPhone(content: MaterialRequestContent) {
    const code = options?.workItems.find((item) => item.id === content.workItemId)?.code ?? "";
    const kept = await queueOutboxItem(
      materialRequestOutboxItem({
        contractId,
        command: { ...content, requestId: requestId.current },
        label: `${code} · ${content.lines.map((line) => line.material).join("، ")}`.slice(0, 160),
        now: new Date(),
      }),
    );
    if (kept) finish(outbox.keptOnPhone);
    else setError(outbox.couldNotKeep);
  }

  async function send(content: MaterialRequestContent) {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      if (phoneIsOffline()) return await keepOnPhone(content);
      const result = await sendPurchasing<MaterialRequestBoard & { requestId: string }>(
        `/api/contracts/${encodeURIComponent(contractId)}/material-requests`,
        "POST",
        { ...content, requestId: requestId.current },
      );
      if (result.ok) {
        setOptions(optionsOf(result.data));
        setKeptAt(null);
        const sent = result.data.requests.find((request) => request.id === result.data.requestId);
        finish(interpolate(all.form.sent, { number: sent ? requestLabel(sent.number) : "" }));
      } else if (result.status === 0 && phoneIsOffline()) {
        await keepOnPhone(content);
      } else if (result.status === 409) {
        requestId.current = crypto.randomUUID();
        setError(all.form.alreadySent);
      } else {
        setError(materialRequestError(result.status, result.code, all));
      }
    } finally {
      setBusy(false);
    }
  }

  const query = new URLSearchParams({ projectId, contractId });
  return (
    <div className="grid gap-3" lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
      {keptAt ? (
        <p className="text-sm" role="status">
          {interpolate(all.form.fromPhone, { when: formatProjectDateTime(keptAt, locale, timeZone) })}
        </p>
      ) : null}
      <MaterialRequestForm
        key={formKey}
        locale={locale}
        workItems={options.workItems}
        today={options.today}
        managerAsks={options.canLink}
        busy={busy}
        error={error}
        onSend={(content) => void send(content)}
      />
      {/* Under the form, next to the button the person just pressed. */}
      {done ? (
        <p className="text-success text-sm font-medium" role="status">
          {done}
        </p>
      ) : null}
      <Link className="w-fit text-sm underline underline-offset-4" href={`/dashboard/site/material-requests?${query}`}>
        {all.form.seeAll}
      </Link>
    </div>
  );
}
