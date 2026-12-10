"use client";

import { useEffect, useState } from "react";

import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { myDrafts, writeDraft } from "@/lib/form-drafts/form-drafts.client";
import type { ListedDraft } from "@/lib/form-drafts/form-drafts.mjs";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { interpolate } from "@/lib/i18n/dashboard-locale";
import { formDraftsCopy, relativeTime } from "@/lib/i18n/form-drafts-copy";

const SHOWN = 3;

/** Links inside the brief: underlined at rest, thicker on hover, with the app focus ring. */
export const BRIEF_LINK =
  "rounded-sm font-medium underline decoration-1 underline-offset-[5px] hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** This account's drafts on this device, kept current when a draft is saved or removed (here or in another tab). */
function useMyDrafts(accountId: string) {
  const [drafts, setDrafts] = useState<ListedDraft[] | null>(null);
  useEffect(() => {
    const read = () => setDrafts(myDrafts(accountId));
    read();
    window.addEventListener("ba-drafts-changed", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("ba-drafts-changed", read);
      window.removeEventListener("storage", read);
    };
  }, [accountId]);
  return drafts;
}

/** The third sentence of the brief: the newest unfinished draft, with a link back to it. Nothing when there is none. */
export function DraftSentence({ accountId, locale }: { accountId: string; locale: DashboardLocale }) {
  const drafts = useMyDrafts(accountId);
  const copy = formDraftsCopy[locale];
  const newest = drafts?.[0];
  if (!newest) return null;
  const [before, after = ""] = copy.brief.draft.split("{title}");
  const when = relativeTime(newest.savedAt, Date.now(), locale);
  return (
    <p>
      {interpolate(before, { when })}
      <bdi>{newest.title || copy.leftOff.untitled}</bdi>
      {interpolate(after, { when })}
      <Link className={BRIEF_LINK} href={newest.path} prefetch={false}>
        {copy.brief.carryOn}
      </Link>
      .
    </p>
  );
}

/** "Where you left off": unfinished forms on this device, newest first, each with Carry on and Discard. */
export function LeftOffPanel({
  accountId,
  locale,
  hideWhenEmpty = false,
}: {
  accountId: string;
  locale: DashboardLocale;
  /** Home leaves the panel out until there is an unfinished form to carry on with. */
  hideWhenEmpty?: boolean;
}) {
  const drafts = useMyDrafts(accountId);
  const copy = formDraftsCopy[locale];
  const numbers = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-US");
  if (hideWhenEmpty && (drafts === null || drafts.length === 0)) return null;
  return (
    <section aria-labelledby="left-off-title" className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold" id="left-off-title">
        {copy.leftOff.title}
      </h2>
      {drafts === null ? (
        <div aria-hidden="true" className="bg-muted h-24 animate-pulse rounded-lg" />
      ) : drafts.length === 0 ? (
        <p className="text-muted-foreground text-sm">{copy.leftOff.empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {drafts.slice(0, SHOWN).map((draft) => {
            const title = draft.title || copy.leftOff.untitled;
            const share = draft.total > 0 ? Math.min(100, Math.round((draft.filled / draft.total) * 100)) : 0;
            return (
              <li className="bg-card flex flex-col gap-2 rounded-lg border px-4 py-3" key={draft.key}>
                <p className="truncate text-sm font-semibold" dir="auto">
                  {title}
                </p>
                <div
                  aria-label={interpolate(copy.leftOff.filled, {
                    filled: numbers.format(draft.filled),
                    total: numbers.format(draft.total),
                  })}
                  className="bg-border h-1 overflow-hidden rounded-full"
                  role="img"
                >
                  <div className="bg-foreground h-1 rounded-full" style={{ width: `${share}%` }} />
                </div>
                <p className="text-muted-foreground text-[0.8125rem]">
                  {interpolate(copy.leftOff.filled, {
                    filled: numbers.format(draft.filled),
                    total: numbers.format(draft.total),
                  })}
                  {" · "}
                  {interpolate(copy.leftOff.saved, { when: relativeTime(draft.savedAt, Date.now(), locale) })}
                </p>
                <div className="flex gap-2">
                  <Link
                    className={buttonVariants({ size: "sm", className: "min-h-9" })}
                    href={draft.path}
                    prefetch={false}
                  >
                    {copy.carryOn}
                  </Link>
                  <button
                    aria-label={interpolate(copy.leftOff.discardLabel, { title })}
                    className={buttonVariants({ size: "sm", variant: "outline", className: "min-h-9" })}
                    onClick={() => writeDraft(draft.key, null)}
                    type="button"
                  >
                    {copy.leftOff.discard}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-muted-foreground text-xs">{copy.leftOff.note}</p>
    </section>
  );
}
