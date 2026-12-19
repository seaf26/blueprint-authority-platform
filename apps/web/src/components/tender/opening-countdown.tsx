"use client";

import { useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import { tenderHubCopy } from "@/lib/i18n/tender-hub-copy";

/** Live time left until the sealed bids can be opened; reloads the page once when it runs out. */
export function OpeningCountdown({ locale, opensAt }: { locale: DashboardLocale; opensAt: string }) {
  const router = useRouter();
  const [now, setNow] = useState<number | null>(null);
  const target = Date.parse(opensAt);
  const copy = tenderHubCopy[locale].countdown;

  useEffect(() => {
    // No countdown for a time that had already passed when the page loaded.
    if (!(target > Date.now())) return;
    setNow(Date.now());
    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= target) {
        window.clearInterval(timer);
        router.refresh();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [target, router]);

  if (now === null) return null;
  const left = Math.max(0, Math.ceil((target - now) / 1000));
  if (left === 0) {
    return (
      <p className="text-sm font-medium" role="status">
        {copy.reached}
      </p>
    );
  }
  const format = new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", { minimumIntegerDigits: 2 });
  const parts = [
    [copy.days, Math.floor(left / 86400)],
    [copy.hours, Math.floor(left / 3600) % 24],
    [copy.minutes, Math.floor(left / 60) % 60],
    [copy.seconds, left % 60],
  ] as const;

  return (
    <div className="flex flex-col gap-2" role="timer">
      <p className="text-sm font-medium">{copy.title}</p>
      <div className="flex flex-wrap gap-2">
        {parts.map(([label, value]) => (
          <div
            key={label}
            className="flex min-w-16 flex-col items-center rounded-lg border border-current/25 px-3 py-2"
          >
            <span className="text-2xl font-semibold tabular-nums">{format.format(value)}</span>
            <span className="text-xs opacity-80">{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
