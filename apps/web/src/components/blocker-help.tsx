"use client";

import { ArrowRight, BellRing, Siren, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { blockerHelpCopy } from "@/lib/i18n/blocker-help-copy";
import { useDocumentLocale } from "@/lib/i18n/use-document-locale";
import { csrfToken } from "@/lib/onboarding-client";

/**
 * Owner decision 17 Dec 2026, used wherever an action is blocked: each blocker says why in plain words; if the viewer
 * can fix it there is a button to the exact place; if not, it names who can and, once the viewer pressed the blocked
 * action (`notify`), says when they were told. The server decides who can fix it and sends the reminder (bell, and the
 * contract chat on contract pages), once a day per person.
 */
export type Blocker = {
  /** Server blocker kind, e.g. "design.revision-awaiting-ceo". Leave out for a blocker nobody else can clear (e.g. a time). */
  kind?: string;
  /** The record the blocker is about (revision, comment, tender, contract). Left out for project-wide blockers. */
  subjectId?: string;
  /** Short name of the record, e.g. "ZH-S-101". */
  label?: string;
  /** Plain reason, already in the page's language. */
  reason: string;
  /** Where the viewer fixes it when the server says they can; the server's own link wins. */
  fixHref?: string;
};

type Help = {
  key: string;
  canFix: boolean;
  targetPath: string | null;
  fixers: string[];
  toldAt: string | null;
  scheduledFor: string | null;
  urgent: boolean;
  canUrgent: boolean;
};

function keyOf(projectId: string, blocker: Blocker): string {
  return `${blocker.kind}:${blocker.subjectId ?? projectId}`;
}

export function BlockerHelp({
  projectId,
  blockers,
  notify = false,
  title,
  intro,
  bare = false,
}: {
  projectId: string;
  blockers: Blocker[];
  /** True when the viewer just pressed the blocked action: the people who can fix it are told. */
  notify?: boolean;
  title?: ReactNode;
  intro?: ReactNode;
  /** Rows only, without the amber box (for lists that already have their own frame). */
  bare?: boolean;
}) {
  const locale = useDocumentLocale();
  const copy = blockerHelpCopy[locale];
  const asked = useMemo(
    () => blockers.filter((blocker) => blocker.kind).map((blocker) => ({ kind: blocker.kind as string, ...(blocker.subjectId ? { subjectId: blocker.subjectId } : {}) })),
    [blockers],
  );
  const askedKey = JSON.stringify(asked);
  const [help, setHelp] = useState<Record<string, Help> | null>(null);
  const [sendingUrgent, setSendingUrgent] = useState<string | null>(null);

  const ask = useCallback(
    async (items: Array<{ kind: string; subjectId?: string }>, options: { notify: boolean; urgent: boolean }) => {
      const csrf = csrfToken();
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/blocker-help`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", ...(csrf ? { "X-CSRF-Token": csrf } : {}) },
        body: JSON.stringify({ items: items.slice(0, 20), notify: options.notify, urgent: options.urgent, locale }),
      }).catch(() => null);
      const body = response?.ok ? ((await response.json().catch(() => null)) as { items?: Help[] } | null) : null;
      return body?.items ?? [];
    },
    [projectId, locale],
  );

  useEffect(() => {
    const items = JSON.parse(askedKey) as Array<{ kind: string; subjectId?: string }>;
    if (items.length === 0) {
      setHelp({});
      return;
    }
    let live = true;
    void ask(items, { notify, urgent: false }).then((answers) => {
      if (!live) return;
      const map: Record<string, Help> = {};
      for (const item of answers) map[item.key] = item;
      setHelp(map);
    });
    return () => {
      live = false;
    };
  }, [askedKey, ask, notify]);

  /** Owner request 17 Dec 2026: send at once, even outside working hours, and post it in the team chat group. */
  async function sendUrgent(blocker: Blocker) {
    if (!blocker.kind) return;
    const key = keyOf(projectId, blocker);
    setSendingUrgent(key);
    const answers = await ask([{ kind: blocker.kind, ...(blocker.subjectId ? { subjectId: blocker.subjectId } : {}) }], {
      notify: true,
      urgent: true,
    });
    setSendingUrgent(null);
    setHelp((current) => {
      const next = { ...(current ?? {}) };
      for (const item of answers) next[item.key] = item;
      return next;
    });
  }

  if (blockers.length === 0) return null;

  const names = (list: string[]) =>
    list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(locale === "ar" ? "، " : ", ")}${copy.and}${list[list.length - 1]}`;
  const time = (iso: string) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  const dayTime = (iso: string) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
      weekday: "long",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  const status = (found: Help | undefined) => {
    if (help === null) return copy.checking;
    if (!found || found.fixers.length === 0) return copy.noFixer;
    const who = names(found.fixers);
    if (found.urgent && found.toldAt) return copy.urgentSent.replace("{names}", who).replace("{time}", time(found.toldAt));
    if (found.toldAt) return copy.told.replace("{names}", who).replace("{time}", time(found.toldAt));
    if (found.scheduledFor) return copy.scheduled.replace("{names}", who).replace("{time}", dayTime(found.scheduledFor));
    return `${copy.onlyThey.replace("{names}", who)} ${copy.willTell}`;
  };

  const rows = (
    <ul className="space-y-2">
      {blockers.map((blocker, index) => {
        const found = blocker.kind ? help?.[keyOf(projectId, blocker)] : undefined;
        const href = found?.canFix ? (found.targetPath ?? blocker.fixHref) : !blocker.kind ? blocker.fixHref : undefined;
        return (
          <li
            className="rounded-md border border-amber-200 bg-background/80 p-2.5 text-foreground dark:border-amber-900"
            // biome-ignore lint/suspicious/noArrayIndexKey: blockers have no id of their own; the list is fixed per render.
            key={`${blocker.kind ?? "reason"}-${blocker.subjectId ?? index}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 flex-1">
                {blocker.label ? (
                  <>
                    <span className="font-medium" dir="auto">
                      {blocker.label}
                    </span>
                    {" · "}
                  </>
                ) : null}
                <span dir="auto">{blocker.reason}</span>
              </p>
              {href ? (
                <Button asChild size="sm" variant="outline">
                  <Link href={href}>
                    {copy.fixIt}
                    <ArrowRight aria-hidden className="rtl:rotate-180" />
                  </Link>
                </Button>
              ) : null}
            </div>
            {blocker.kind && !found?.canFix ? (
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                <p className={`flex min-w-0 flex-1 items-start gap-1.5 text-xs ${found?.urgent ? "font-medium text-red-700 dark:text-red-300" : "text-muted-foreground"}`}>
                  <BellRing aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                  <span>{status(found)}</span>
                </p>
                {found?.canUrgent ? (
                  <Button
                    className="border-red-300 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950/40"
                    disabled={sendingUrgent !== null}
                    onClick={() => void sendUrgent(blocker)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    <Siren aria-hidden />
                    {sendingUrgent === keyOf(projectId, blocker) ? copy.urgentSending : copy.urgentButton}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );

  if (bare) return rows;
  return (
    <div
      className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950 text-sm dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
      role="alert"
    >
      <p className="flex items-center gap-2 font-semibold">
        <TriangleAlert aria-hidden className="size-4 shrink-0" />
        {title ?? copy.title}
      </p>
      {intro ? <p>{intro}</p> : null}
      {rows}
    </div>
  );
}
