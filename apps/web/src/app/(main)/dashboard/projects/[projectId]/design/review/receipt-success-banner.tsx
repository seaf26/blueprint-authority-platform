"use client";

import { useEffect, useState } from "react";

import { CheckCircle2, X } from "lucide-react";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { interpolate } from "@/lib/i18n/dashboard-locale";
import { receiptSuccessCopy } from "@/lib/i18n/receipt-success-copy";

/** What the receipt form leaves behind for this banner after a package is received. */
export type ReceiptDone = { issueNumber: string; reviewers: string[]; at: number };

export const receiptDoneKey = (projectId: string) => `bp-receipt-done:${projectId}`;
export const RECEIPT_DONE_EVENT = "bp-receipt-done";

/**
 * Owner request 16 Dec 2026: after "Record receipt" the package leaves the inbox, so the page
 * shows a green confirmation of what happened and who reviews next. Kept for ten minutes or until closed.
 */
export function ReceiptSuccessBanner({ projectId, locale }: { projectId: string; locale: DashboardLocale }) {
  const [done, setDone] = useState<ReceiptDone | null>(null);
  const copy = receiptSuccessCopy[locale];

  useEffect(() => {
    const read = () => {
      try {
        const value = JSON.parse(sessionStorage.getItem(receiptDoneKey(projectId)) ?? "null") as ReceiptDone | null;
        setDone(
          value && typeof value.issueNumber === "string" && Date.now() - value.at < 10 * 60 * 1000 ? value : null,
        );
      } catch {
        setDone(null);
      }
    };
    read();
    window.addEventListener(RECEIPT_DONE_EVENT, read);
    return () => window.removeEventListener(RECEIPT_DONE_EVENT, read);
  }, [projectId]);

  if (!done) return null;
  const names = done.reviewers.join(locale === "ar" ? "، " : ", ");

  return (
    <div
      className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
      role="status"
    >
      <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-semibold">{interpolate(copy.title, { number: done.issueNumber })}</p>
        <p className="text-sm">{names ? interpolate(copy.body, { names }) : copy.bodyNoNames}</p>
      </div>
      <button
        aria-label={copy.close}
        className="rounded p-1 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
        onClick={() => {
          sessionStorage.removeItem(receiptDoneKey(projectId));
          setDone(null);
        }}
        type="button"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
